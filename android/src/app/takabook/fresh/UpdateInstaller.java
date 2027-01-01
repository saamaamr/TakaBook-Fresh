package app.takabook.fresh;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.widget.Toast;
import java.io.*;
import java.lang.ref.WeakReference;

/** Only Android's package installer receives the private, verified APK. */
public final class UpdateInstaller extends BroadcastReceiver {
    private static final String RESULT="app.takabook.fresh.INSTALL_RESULT";
    private static WeakReference<Activity> visible=new WeakReference<>(null);
    private static Intent confirmation;

    static void resume(Activity screen){
        visible=new WeakReference<>(screen);
        if(confirmation==null)return;
        Intent next=confirmation;
        confirmation=null;
        try{screen.startActivity(next);}
        catch(RuntimeException e){message(screen,"Couldn’t open Android’s installer. Try again in App updates.");}
    }

    static void pause(Activity screen){
        if(visible.get()==screen)visible.clear();
    }

    static PackageInstaller.SessionParams params(Context context,long size){
        PackageInstaller.SessionParams p=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(context.getPackageName());
        p.setSize(size);
        if(Build.VERSION.SDK_INT>=31)
            p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        return p;
    }

    // Stage on a worker thread. Closing the stream before commit is mandatory.
    static int stage(Context context,File apk,Release release)throws Exception{
        PackageInstaller manager=context.getPackageManager().getPackageInstaller();
        if(!release.packageName.equals(context.getPackageName())||apk.length()!=release.size)
            throw new IOException("Mismatched update");
        int id=manager.createSession(params(context,release.size));
        try(PackageInstaller.Session session=manager.openSession(id);
            InputStream in=new FileInputStream(apk);
            OutputStream out=session.openWrite("base.apk",0,release.size)){
            byte[] buffer=new byte[32768];
            for(int n;(n=in.read(buffer))!=-1;){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                out.write(buffer,0,n);
            }
            session.fsync(out);
            return id;
        }catch(Exception e){abandon(context,id);throw e;}
    }

    static void abandon(Context context,int id){
        try{context.getPackageManager().getPackageInstaller().abandonSession(id);}
        catch(RuntimeException ignored){}
    }

    static void commit(Activity screen,int id)throws Exception{
        // Android fills in status and the user confirmation Intent. Only this
        // explicit, non-exported receiver can receive the mutable result.
        Intent callback=new Intent(screen,UpdateInstaller.class).setAction(RESULT);
        int flags=PendingIntent.FLAG_UPDATE_CURRENT;
        if(Build.VERSION.SDK_INT>=31)flags|=PendingIntent.FLAG_MUTABLE;
        PendingIntent status=PendingIntent.getBroadcast(screen,id,callback,flags);
        try(PackageInstaller.Session session=screen.getPackageManager().getPackageInstaller().openSession(id)){
            session.commit(status.getIntentSender());
        }
    }

    @Override public void onReceive(Context context,Intent intent){
        if(!RESULT.equals(intent.getAction()))return;
        int status=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
            Intent next=intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if(next!=null){
                confirmation=next;
                Activity screen=visible.get();
                if(screen!=null&&!screen.isFinishing()&&!screen.isDestroyed())resume(screen);
                return;
            }
        }
        if(status==PackageInstaller.STATUS_SUCCESS)return;
        if(status==PackageInstaller.STATUS_FAILURE_ABORTED)message(context,"Update canceled. Your app is unchanged.");
        else if(status==PackageInstaller.STATUS_FAILURE_STORAGE)message(context,"Free up space and try the update again.");
        else message(context,"Android could not install this update. Keep TakaBook installed and retry.");
    }

    private static void message(Context context,String text){
        Toast.makeText(context,text,Toast.LENGTH_LONG).show();
    }
}
