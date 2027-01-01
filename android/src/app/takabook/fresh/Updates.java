package app.takabook.fresh;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** Release discovery uses only public metadata and also works before login. */
final class Updates {
    static final String ACTION="app.takabook.fresh.CHECK_UPDATE";
    static final String CHANNEL="app_updates";
    private static final int ID=212;
    private static final long INTERVAL=TimeUnit.HOURS.toMillis(6);
    private static final long RETRY=TimeUnit.MINUTES.toMillis(20);
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static final Handler main=new Handler(Looper.getMainLooper());

    interface Callback { void result(Release release,boolean failed); }

    private static SharedPreferences prefs(Context c){
        return c.getSharedPreferences("app_updates",Context.MODE_PRIVATE);
    }

    static void resume(Context c,Callback onAvailable){
        Context app=c.getApplicationContext();
        worker.execute(()->{
            schedule(app);
            discover(app,false,onAvailable);
        });
    }

    static void check(Context c,Callback callback){
        Context app=c.getApplicationContext();
        worker.execute(()->discover(app,true,callback));
    }

    static Future<?> background(Context c,Runnable finished){
        Context app=c.getApplicationContext();
        return worker.submit(()->{
            try{discover(app,false,null);}
            finally{main.post(finished);}
        });
    }

    static void dismiss(Context c,int versionCode){
        prefs(c).edit().putInt("dismissed",versionCode).apply();
        cancel(c);
    }

    private static void schedule(Context app){
        try{
            JobScheduler scheduler=app.getSystemService(JobScheduler.class);
            if(scheduler==null||scheduler.getPendingJob(ID)!=null)return;
            scheduler.schedule(new JobInfo.Builder(ID,new ComponentName(app,UpdateJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true).setPeriodic(INTERVAL).build());
        }catch(RuntimeException unavailable){
            // Foreground checks must work even on phones that reject background jobs.
        }
    }

    private static void discover(Context app,boolean manual,Callback callback){
        SharedPreferences p=prefs(app);
        int installed=Release.installed(app);
        if(installed<0){
            if(manual)main.post(()->callback.result(null,true));
            return;
        }
        if(p.getInt("installed",-1)!=installed){
            // Do not keep an old upgrade prompt after an install, even while offline.
            p.edit().putInt("installed",installed).remove("release").remove("checked").apply();
            main.post(()->cancel(app));
        }
        long age=System.currentTimeMillis()-p.getLong("checked",0);
        boolean failed=p.getBoolean("failed",false);
        if(!manual&&age>=0&&age<(failed?RETRY:INTERVAL)&&p.contains("checked")){
            if(failed||!p.contains("release"))return;
            try{
                // A background check may have found this version before notifications
                // were allowed. Reconsider it without another network request.
                Release cached=Release.parse(app,new JSONObject(p.getString("release","")));
                if(cached!=null)main.post(()->announce(app,cached,callback));
                return;
            }catch(Exception invalidCache){
                // Fetch a clean copy below.
            }
        }
        try{
            Release release=Release.check(app);
            if(Thread.currentThread().isInterrupted())return;
            SharedPreferences.Editor edit=p.edit().putLong("checked",System.currentTimeMillis()).putBoolean("failed",false);
            if(release==null)edit.remove("release");
            else edit.putString("release",release.json().toString());
            edit.apply();
            main.post(()->{
                if(release==null)cancel(app);
                if(manual)callback.result(release,false);
                else if(release!=null)announce(app,release,callback);
            });
        }catch(Exception unavailable){
            if(Thread.currentThread().isInterrupted())return;
            p.edit().putLong("checked",System.currentTimeMillis()).putBoolean("failed",true).apply();
            if(manual)main.post(()->callback.result(null,true));
        }
    }

    private static void cancel(Context app){
        try{
            NotificationManager manager=app.getSystemService(NotificationManager.class);
            if(manager!=null)manager.cancel(ID);
        }catch(RuntimeException unavailable){}
    }

    private static void announce(Context app,Release release,Callback onAvailable){
        SharedPreferences p=prefs(app);
        if(p.getInt("dismissed",0)==release.versionCode)return;
        if(p.getInt("notified",0)!=release.versionCode){
            try{
                if(post(app,release))p.edit().putInt("notified",release.versionCode).apply();
            }catch(RuntimeException unavailable){
                // System notifications are optional. Keep the in-app prompt available.
            }
        }
        if(onAvailable!=null)onAvailable.result(release,false);
    }

    private static boolean post(Context app,Release release){
        NotificationManager manager=app.getSystemService(NotificationManager.class);
        if(manager==null||!manager.areNotificationsEnabled())return false;
        if(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                !=PackageManager.PERMISSION_GRANTED)return false;
        NotificationChannel channel=new NotificationChannel(CHANNEL,"App updates",NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("New versions of "+app.getString(R.string.app_name));
        manager.createNotificationChannel(channel);
        NotificationChannel current=manager.getNotificationChannel(CHANNEL);
        if(current==null||current.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
        Intent open=new Intent(app,TakaBookActivity.class).setAction(ACTION)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap=PendingIntent.getActivity(app,ID,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification alert=new Notification.Builder(app,CHANNEL)
            .setSmallIcon(R.drawable.ic_update)
            .setColor(app.getColor(R.color.brand))
            .setContentTitle("Update available")
            .setContentText(app.getString(R.string.app_name)+" "+release.versionName+" is ready. Tap to review.")
            .setCategory(Notification.CATEGORY_STATUS)
            .setOnlyAlertOnce(true).setAutoCancel(true).setContentIntent(tap).build();
        manager.notify(ID,alert);
        return true;
    }
}
