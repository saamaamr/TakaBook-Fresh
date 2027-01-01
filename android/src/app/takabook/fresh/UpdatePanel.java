package app.takabook.fresh;

import android.Manifest;
import android.app.AlertDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import java.io.File;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.json.JSONObject;

/** Coordinates the in-app notice, optional Android alerts and a user-initiated update. */
final class UpdatePanel {
    static final int NOTIFICATIONS=230,INSTALL_ACCESS=231;
    private static final String ASKED="asked_for_update_notifications",LATER="deferred_alert_invitation";
    private static final ExecutorService downloads=Executors.newSingleThreadExecutor();
    private final TakaBookActivity screen;
    private final SharedPreferences preferences;
    private final Store store;
    private final String current;
    private LinearLayout slot;
    private boolean invite,active;
    private Release available,awaitingAccess;
    private Future<?> work;

    UpdatePanel(TakaBookActivity screen,Store store,Bundle saved){
        this.screen=screen;
        this.store=store;
        preferences=screen.getPreferences(Context.MODE_PRIVATE);
        String version="";
        try{version=screen.getPackageManager().getPackageInfo(screen.getPackageName(),0).versionName;}
        catch(PackageManager.NameNotFoundException ignored){}
        current=version;
        if(saved!=null&&saved.containsKey("updateAccess")){
            try{awaitingAccess=Release.parse(screen,new JSONObject(saved.getString("updateAccess")));}
            catch(Exception ignored){}
        }
    }
    String version(){return current;}
    void save(Bundle out){
        if(awaitingAccess!=null)out.putString("updateAccess",awaitingAccess.json().toString());
    }
    private boolean alive(){return !screen.isFinishing()&&!screen.isDestroyed();}
    void resume(){
        active=true;
        UpdateInstaller.resume(screen);
        // A notification can cold-start before the encrypted store has opened.
        // Let the initial screen finish before placing a dialog over it.
        if(slot!=null||store.state!=null)handleTap();
        refresh();
        Updates.resume(screen,(release,failed)->{
            if(!alive()||release==null)return;
            available=release;
            refresh();
        });
    }
    private void handleTap(){
        if(!active||!Updates.ACTION.equals(screen.getIntent().getAction()))return;
        screen.getIntent().setAction(null);
        if(screen.editing())screen.say("Finish your current task, then tap Check for updates.");
        else check();
    }
    void pause(){
        active=false;
        UpdateInstaller.pause(screen);
    }
    void destroy(){
        if(work!=null)work.cancel(true);
    }
    private boolean notificationsAllowed(){
        if(Build.VERSION.SDK_INT>=33&&screen.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return false;
        NotificationManager m=screen.getSystemService(NotificationManager.class);
        if(m==null||!m.areNotificationsEnabled())return false;
        NotificationChannel channel=m.getNotificationChannel(Updates.CHANNEL);
        return channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    void alerts(){
        if(Build.VERSION.SDK_INT>=33&&screen.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED
            &&(!preferences.getBoolean(ASKED,false)||screen.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))){
            preferences.edit().putBoolean(ASKED,true).apply();
            screen.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS);
            return;
        }
        try{
            screen.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,screen.getPackageName()));
        }catch(RuntimeException e){screen.say("Open Android Settings and choose Notifications for TakaBook.");}
    }
    void onPermission(){
        if(!notificationsAllowed())screen.say("You’ll still see updates inside TakaBook.");
        refresh();
        Updates.resume(screen,(r,failed)->{if(alive()){available=r;refresh();}});
    }
    void attach(LinearLayout page,boolean onHome){
        slot=screen.col(page);
        invite=onHome;
        refresh();
        handleTap();
    }
    private void refresh(){
        if(slot==null)return;
        slot.removeAllViews();
        if(available!=null){
            LinearLayout card=screen.card(slot);
            screen.label(card,"Update available",17,TakaBookActivity.TEAL,true);
            screen.hint(card,"TakaBook "+available.versionName+" is ready to install.");
            LinearLayout row=screen.row(card);
            screen.grow(screen.button(row,"View update","updates"));
            screen.grow(screen.link(row,"Later","laterUpdate"));
        }else if(invite&&Build.VERSION.SDK_INT>=33&&!preferences.getBoolean(ASKED,false)
                &&!preferences.getBoolean(LATER,false)&&!notificationsAllowed()){
            LinearLayout card=screen.card(slot);
            screen.label(card,"App update alerts",17,TakaBookActivity.INK,true);
            screen.hint(card,"Get a notification when a new version is ready.");
            LinearLayout row=screen.row(card);
            screen.grow(screen.soft(row,"Enable alerts","alerts"));
            screen.grow(screen.link(row,"Not now","skipAlerts"));
        }
    }
    void later(){
        if(available!=null)Updates.dismiss(screen,available.versionCode);
        available=null;
        screen.close();
        refresh();
    }
    void skipAlerts(){
        preferences.edit().putBoolean(LATER,true).apply();
        refresh();
    }
    void tools(LinearLayout page){
        LinearLayout card=screen.card(page);
        screen.label(card,"App updates",18,TakaBookActivity.INK,true);
        screen.hint(card,"Version "+current+"  ·  Automatic checks on");
        screen.soft(card,"Check for updates","updates");
        screen.link(card,notificationsAllowed()?"Notification settings":"Enable update alerts","alerts");
    }
    private void spinner(LinearLayout parent,String text){
        screen.hint(parent,text);
        ProgressBar bar=new ProgressBar(screen,null,android.R.attr.progressBarStyleHorizontal);
        bar.setIndeterminate(true);
        parent.addView(bar,-1,-2);
        screen.gap(bar,12);
    }
    void check(){
        LinearLayout p=screen.panel("App updates");
        AlertDialog dialog=screen.currentPanel();
        spinner(p,"Checking for updates…");
        Updates.check(screen,(release,failed)->{
            if(!alive()||!dialog.isShowing())return;
            p.removeAllViews();
            if(failed){
                screen.hint(p,"Couldn’t check for updates. Check your connection and try again.");
                screen.soft(p,"Try again","updates");
                return;
            }
            if(release==null){
                available=null;
                screen.label(p,"You’re up to date",18,TakaBookActivity.TEAL,true);
                screen.hint(p,"TakaBook "+current+" is installed. We’ll check again automatically.");
                refresh();
                return;
            }
            available=release;
            screen.label(p,"TakaBook Fresh "+release.versionName,18,TakaBookActivity.TEAL,true);
            screen.hint(p,String.format(Locale.getDefault(),"Installed %s  ·  Download %.1f MB",current,release.size/1000000d));
            screen.hint(p,"TakaBook will verify the download. Confirm Update when Android asks. Your saved data stays on this phone.");
            screen.button(p,"Update now","installUpdate");
            screen.link(p,"Later","laterUpdate");
            refresh();
        });
    }
    void install(){
        if(available==null){check();return;}
        if(!screen.getPackageManager().canRequestPackageInstalls()){
            LinearLayout p=screen.panel("Allow app updates");
            screen.hint(p,"In Android settings, allow updates from "+screen.getString(R.string.app_name)+", then return here. Android will ask you to confirm each installation.");
            screen.button(p,"Open settings","installAccess");
            screen.link(p,"Cancel","close");
            return;
        }
        start(available);
    }
    void requestAccess(){
        awaitingAccess=available;
        try{
            screen.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:"+screen.getPackageName())),INSTALL_ACCESS);
        }catch(RuntimeException e){
            awaitingAccess=null;
            screen.say("Open Android Settings → Install unknown apps, then choose TakaBook.");
        }
    }
    void accessResult(){
        Release release=awaitingAccess;
        awaitingAccess=null;
        if(release==null)return;
        available=release;
        if(screen.getPackageManager().canRequestPackageInstalls())start(release);
        else screen.say("Update paused. Your current app is unchanged.");
    }
    private void start(Release release){
        LinearLayout p=screen.panel("Updating TakaBook");
        AlertDialog progress=screen.currentPanel();
        spinner(p,"Downloading and verifying "+release.versionName+"…");
        Context app=screen.getApplicationContext();
        Future<?> task=downloads.submit(()->{
            int id=-1;
            File apk=null;
            try{
                apk=release.download(app);
                if(Thread.currentThread().isInterrupted())return;
                id=UpdateInstaller.stage(app,apk,release);
            }catch(Exception ignored){}
            finally{if(apk!=null)apk.delete();}
            final int staged=id;
            screen.runOnUiThread(()->{
                if(!alive()||!progress.isShowing()){
                    if(staged>=0)UpdateInstaller.abandon(app,staged);
                    return;
                }
                p.removeAllViews();
                if(staged>=0&&active){
                    try{
                        UpdateInstaller.commit(screen,staged);
                        progress.dismiss();
                        return;
                    }catch(Exception ignored){}
                }
                if(staged>=0)UpdateInstaller.abandon(app,staged);
                screen.hint(p,active?"The update couldn’t be downloaded, verified or opened. Your current app is unchanged.":"The update paused when you left TakaBook. Keep the app open while updating.");
                screen.soft(p,"Try again","updates");
            });
        });
        work=task;
        progress.setOnDismissListener(d->task.cancel(true));
    }
}
