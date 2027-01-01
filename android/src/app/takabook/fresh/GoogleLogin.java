package app.takabook.fresh;

import android.app.Activity;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;
import androidx.credentials.exceptions.NoCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.concurrent.Executor;

/** An interactive request is scoped to the activity. Never persist or log the ID token. */
final class GoogleLogin {
    interface Listener {
        void onCredential(String token);
        void onError(String message);
    }
    private final Activity activity;
    private final Listener listener;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Executor ui=command -> main.post(command);
    private final CancellationSignal signal=new CancellationSignal();
    private static final String UNAVAILABLE="Google sign-in is unavailable. Update Google Play services or use a pairing code.";

    GoogleLogin(Activity activity,Listener listener){
        this.activity=activity;
        this.listener=listener;
    }
    private boolean open(){
        return !signal.isCanceled()&&!activity.isFinishing()&&!activity.isDestroyed();
    }
    void cancel(){signal.cancel();}
    void start(){
        new Thread(()->{
            try{
                final String nonce=new Network().googleChallenge();
                ui.execute(()->{if(open())chooseAccount(nonce);});
            }catch(Exception e){
                ui.execute(()->{if(open())listener.onError("Could not start Google sign-in. Check your connection and try again.");});
            }
        },"TakaBook-SignIn").start();
    }
    private void chooseAccount(String nonce){
        try{
            GetSignInWithGoogleOption option=new GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_CLIENT_ID)
                .setNonce(nonce).build();
            GetCredentialRequest request=new GetCredentialRequest.Builder().addCredentialOption(option).build();
            CredentialManager.create(activity).getCredentialAsync(activity,request,signal,ui,
                new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
                    @Override public void onResult(GetCredentialResponse result){
                        if(!open())return;
                        Credential c=result.getCredential();
                        if(!(c instanceof CustomCredential)||!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())){
                            listener.onError("Google did not return an account. Please try again.");return;
                        }
                        final String idToken;
                        try{idToken=GoogleIdTokenCredential.createFrom(c.getData()).getIdToken();}
                        catch(Exception e){listener.onError("Could not confirm this Google account. Update Google Play services and try again.");return;}
                        listener.onCredential(idToken);
                    }
                    @Override public void onError(GetCredentialException e){
                        if(!open())return;
                        if(e instanceof GetCredentialCancellationException)listener.onError("");
                        else if(e instanceof NoCredentialException)listener.onError("Add a Google account in Android Settings, then try again.");
                        else if(e instanceof GetCredentialProviderConfigurationException||e instanceof GetCredentialUnsupportedException)listener.onError(UNAVAILABLE);
                        else listener.onError("Google couldn’t complete sign-in. Check your connection and Google Play services, then retry.");
                    }
                });
        }catch(RuntimeException e){listener.onError(UNAVAILABLE);}
    }
    static void clear(Activity activity){
        try{
            CredentialManager.create(activity).clearCredentialStateAsync(new ClearCredentialStateRequest(),null,
                command -> activity.runOnUiThread(command),new CredentialManagerCallback<Void,ClearCredentialException>(){
                    @Override public void onResult(Void unused){}
                    @Override public void onError(ClearCredentialException ignored){}
                });
        }catch(RuntimeException ignored){}
    }
}
