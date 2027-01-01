package app.takabook.fresh;

import android.app.job.JobParameters;
import android.app.job.JobService;
import java.util.concurrent.Future;

/** Independent of ledger sync so an offline-only user can still discover updates. */
public final class UpdateJob extends JobService {
    private JobParameters active;
    private Future<?> work;

    @Override public boolean onStartJob(JobParameters params){
        active=params;
        work=Updates.background(this,()->{
            if(active!=params)return;
            active=null;
            work=null;
            jobFinished(params,false);
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters params){
        if(active==params){
            active=null;
            if(work!=null)work.cancel(true);
            work=null;
        }
        return true;
    }
}
