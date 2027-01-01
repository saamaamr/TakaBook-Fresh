package app.takabook.fresh;

import static app.takabook.fresh.Ledger.*;
import android.content.Context;
import android.os.*;
import android.app.job.*;
import android.content.ComponentName;
import java.util.concurrent.*;
import org.json.JSONObject;

final class Store {
    private static Store instance;
    static synchronized Store get(Context c){
        if(instance==null)instance=new Store(c.getApplicationContext());
        return instance;
    }
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Context ctx;
    private final Network remote=new Network();
    private Vault vault;
    volatile JSONObject state;
    volatile String status="Opening…";
    volatile boolean busy;
    volatile boolean needsLogin;
    volatile String loginError="";
    volatile long checked;
    private Store(Context context){
        ctx=context;
        // A background job can sync a Fresh ledger before the first activity starts.
        loadCurrencies(()->ctx.getResources().openRawResource(R.raw.currencies));
    }
    JSONObject book(){return state==null?null:state.optJSONObject("book");}
    boolean paired(){return !s(state,"token").isEmpty();}
    boolean pending(){return state!=null&&state.has("base");}
    boolean conflict(){return state!=null&&state.has("conflict");}
    private synchronized void commit(JSONObject next)throws Exception{
        vault.save(next);
        state=next;
    }
    synchronized void change(JSONObject original,JSONObject book)throws Exception{
        if(book()!=original||conflict())throw new IllegalStateException();
        if(book.toString().getBytes("UTF-8").length>7800000)throw new IllegalArgumentException();
        JSONObject next=obj("book",book,"base",pending()?state.optJSONObject("base"):original,"rev",state.optLong("rev",-1),
            "at",state.optLong("at"),"owner",s(state,"owner"),"token",s(state,"token"));
        commit(next);status=paired()?"Pending":"On device";
    }
    private void schedule(){
        JobScheduler js=(JobScheduler)ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if(js==null)return;
        for(JobInfo j:js.getAllPendingJobs())if(j.getId()==211)return;
        js.schedule(new JobInfo.Builder(211,new ComponentName(ctx,SyncJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L).build());
    }
    void run(String code,int prefer,Runnable done){run(code,prefer,null,done);}
    synchronized void google(String idToken,Runnable done){
        if(busy){
            // A scheduled read can finish while the account chooser is open.
            queue.execute(()->main.post(()->google(idToken,done)));
        }else run(null,0,idToken,done);
    }
    private synchronized void run(final String code,final int prefer,final String googleCredential,final Runnable done){
        if(busy){if(done!=null)queue.execute(new Runnable(){public void run(){main.post(done);}});return;}
        boolean google=googleCredential!=null;
        if(google)loginError="";
        busy=true;status=google?"Signing in…":"Syncing…";
        queue.execute(new Runnable(){public void run(){
            boolean authenticated=false;
            try{
                if(state==null){
                    vault=new Vault(ctx);state=vault.open();
                    // Keep unsynced edits and the merge base. Never forward old device tokens.
                    if(paired()&&!s(state,"owner").startsWith("u:cf:")){
                        JSONObject offline=copy(state);
                        offline.remove("token");commit(offline);
                    }
                }
                if("unlink".equals(code)){
                    JSONObject snap=state;
                    remote.request("revoke","POST",snap,obj());
                    synchronized(Store.this){
                        JSONObject next=copy(state);next.remove("token");commit(next);needsLogin=false;
                    }
                }else if(google||code!=null){
                    JSONObject pair=google?remote.google(googleCredential):remote.pair(code);
                    JSONObject old=state;
                    if(!Network.compatible(s(old,"owner"),s(pair,"owner"))){
                        try{remote.request("revoke","POST",pair,obj());}catch(Exception ignored){}
                        if(google)loginError="This phone has a different ledger. Sign in with the Google account used for this ledger.";
                        status="Different ledger";return;
                    }
                    synchronized(Store.this){
                        JSONObject next=copy(state);
                        set(next,"rev",-1);set(next,"owner",s(pair,"owner"));set(next,"token",s(pair,"token"));
                        commit(next);needsLogin=false;authenticated=true;
                    }
                    if(!s(old,"token").isEmpty()&&!s(old,"token").equals(s(pair,"token"))){
                        try{remote.request("revoke","POST",old,obj());}catch(Exception ignored){}
                    }
                }
                if(!paired()){status=book()==null?"Sign in":"On device";return;}
                if(conflict()&&prefer==0){status="Review changes";return;}
                for(int i=0;i<3;i++){
                    JSONObject snap=state;
                    JSONObject next;
                    try{next=remote.sync(snap,prefer);}
                    catch(Network.Failure e){if(e.status==409&&i<2)continue;throw e;}
                    synchronized(Store.this){
                        if(snap!=state)continue;
                        if(next!=snap)commit(next);
                        checked=System.currentTimeMillis();needsLogin=false;
                        status=conflict()?"Review changes":"Synced";return;
                    }
                }
                status="Pending";
            }catch(Network.Failure e){
                if(google&&!authenticated){
                    loginError=e.status==403?"This Google account could not sign in to this ledger.":
                        e.status==401?"Sign-in expired or could not be verified. Try signing in again.":
                        "Google sign-in is temporarily unavailable. Please try again.";
                    status=paired()&&!needsLogin?"Connected":"Sign in";
                }else if(e.status==401||e.status==403){
                    if(code==null||authenticated||"unlink".equals(code))needsLogin=true;
                    status=needsLogin?"Sign in again":"Check pairing code";
                }else status=e.status==413?"Ledger too large":e.status==422?"Check ledger":"Sync delayed";
            }catch(Exception e){
                if(google&&!authenticated)loginError="Couldn’t connect your Google account. Check your connection and try again.";
                status=state==null?"Cannot open storage":pending()?"Offline · pending":"Offline";
            }finally{
                // Background work is optional. Retry scheduling on the next foreground sync.
                if(state!=null&&paired()&&!needsLogin){
                    try{schedule();}catch(RuntimeException unavailable){}
                }
                busy=false;if(done!=null)main.post(done);
            }
        }});
    }
}
