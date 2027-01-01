package app.takabook.fresh;

import android.app.job.*;
public final class SyncJob extends JobService {
    @Override public boolean onStartJob(final JobParameters params){
        Store.get(this).run(null,0,new Runnable(){public void run(){jobFinished(params,false);}});
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){return false;}
}
