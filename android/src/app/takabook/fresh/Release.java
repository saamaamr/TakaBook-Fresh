package app.takabook.fresh;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** A checked release descriptor. Network and APK inspection run off the UI thread. */
final class Release {
    private static final String EDITION="fresh";
    private static final String APK_TYPE="application/vnd.android.package-archive";
    private static final long MAX_BYTES=32L*1024*1024;
    final String versionName,packageName,sha256;
    final int versionCode;
    final long size;

    private Release(String pkg,int code,String name,String hash,long bytes){
        packageName=pkg;versionCode=code;versionName=name;sha256=hash;size=bytes;
    }

    @SuppressWarnings("deprecation")
    private static long code(PackageInfo info){
        return Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode;
    }

    static int installed(Context ctx){
        try{
            long value=code(ctx.getPackageManager().getPackageInfo(ctx.getPackageName(),0));
            if(value>0&&value<=Integer.MAX_VALUE)return (int)value;
        }catch(PackageManager.NameNotFoundException|RuntimeException ignored){}
        return -1;
    }

    JSONObject json(){
        return Ledger.obj("packageName",packageName,"versionCode",versionCode,
            "versionName",versionName,"sha256",sha256,"size",size);
    }

    private static long integer(Object value)throws IOException{
        if(!(value instanceof Integer||value instanceof Long))throw new IOException("Invalid release number");
        return ((Number)value).longValue();
    }

    static Release parse(Context ctx,JSONObject data)throws Exception{
        String pkg=data.getString("packageName"),name=data.getString("versionName"),hash=data.getString("sha256");
        long next=integer(data.get("versionCode")),bytes=integer(data.get("size"));
        if(!ctx.getPackageName().equals(pkg)||next<1||next>Integer.MAX_VALUE||
           !(data.opt("versionName") instanceof String)||!name.matches("[0-9]+([.][0-9]+){1,3}")||name.length()>32||
           !hash.matches("[0-9a-f]{64}")||bytes<1||bytes>MAX_BYTES)
            throw new IOException("Invalid release metadata");
        int current=installed(ctx);
        if(current<1)throw new IOException("Cannot identify installed version");
        return next<=current?null:new Release(pkg,(int)next,name,hash,bytes);
    }

    // Never redirect a release check or APK download away from the configured origin.
    private static HttpsURLConnection open(String route,String type)throws IOException{
        URL url=new URL(BuildConfig.TAKABOOK_ORIGIN+"/mobile/"+route+"/"+EDITION);
        HttpsURLConnection con=(HttpsURLConnection)url.openConnection();
        con.setInstanceFollowRedirects(false);
        con.setUseCaches(false);
        con.setConnectTimeout(12000);
        con.setReadTimeout(22000);
        con.setRequestProperty("Accept",type);
        con.setRequestProperty("Accept-Encoding","identity");
        return con;
    }

    private static void requireType(HttpsURLConnection con,String expected)throws IOException{
        String type=con.getContentType();
        if(type==null||!expected.equalsIgnoreCase(type.split(";",2)[0].trim()))
            throw new IOException("Unexpected update response");
    }

    static Release check(Context ctx)throws Exception{
        HttpsURLConnection con=open("release","application/json");
        try{
            if(con.getResponseCode()!=200)throw new IOException("Update check failed");
            requireType(con,"application/json");
            byte[] body=Ledger.read(con.getInputStream(),8192);
            return parse(ctx,new JSONObject(new String(body,StandardCharsets.UTF_8)));
        }finally{con.disconnect();}
    }

    private void fetch(File temp)throws Exception{
        HttpsURLConnection con=open("update",APK_TYPE);
        try{
            int status=con.getResponseCode();
            if(status!=200)throw new IOException("Update download failed");
            requireType(con,APK_TYPE);
            long length=con.getContentLengthLong();
            if(length>=0&&length!=size)throw new IOException("Unexpected update size");
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            try(InputStream in=con.getInputStream();FileOutputStream out=new FileOutputStream(temp)){
                byte[] buf=new byte[32768];
                long total=0;
                int n;
                while((n=in.read(buf))!=-1){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                    total+=n;
                    if(total>size)throw new IOException("Oversized update");
                    digest.update(buf,0,n);
                    out.write(buf,0,n);
                }
                if(total!=size)throw new IOException("Incomplete update");
                out.getFD().sync();
            }
            StringBuilder hash=new StringBuilder(64);
            for(byte b:digest.digest())hash.append(String.format(Locale.ROOT,"%02x",b&255));
            if(!sha256.contentEquals(hash))throw new IOException("Update checksum mismatch");
        }finally{con.disconnect();}
    }

    @SuppressWarnings("deprecation")
    private static Signature currentSigner(PackageInfo info)throws IOException{
        if(Build.VERSION.SDK_INT>=28){
            if(info.signingInfo!=null&&!info.signingInfo.hasMultipleSigners()){
                Signature[] history=info.signingInfo.getSigningCertificateHistory();
                // Compare the current certificate only. Older certificates must not authorize an update.
                if(history!=null&&history.length>0)return history[history.length-1];
            }
        }else if(info.signatures!=null&&info.signatures.length==1)return info.signatures[0];
        throw new IOException("Missing or multiple update signers");
    }

    @SuppressWarnings("deprecation")
    private void verify(Context ctx,File candidate)throws Exception{
        PackageManager pm=ctx.getPackageManager();
        int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageInfo current=pm.getPackageInfo(ctx.getPackageName(),flags);
        PackageInfo next=pm.getPackageArchiveInfo(candidate.getAbsolutePath(),flags);
        if(next==null||!packageName.equals(current.packageName)||!packageName.equals(next.packageName)||
            !versionName.equals(next.versionName)||code(next)!=versionCode||versionCode<=code(current)||
            !currentSigner(current).equals(currentSigner(next)))throw new IOException("Update identity mismatch");
    }

    File download(Context ctx)throws Exception{
        File dir=new File(ctx.getCacheDir(),"updates");
        if(!dir.mkdirs()&&!dir.isDirectory())throw new IOException("Cannot create update cache");
        // PackageManager needs an .apk extension even before publication.
        File temp=File.createTempFile("pending-",".apk",dir);
        try{
            fetch(temp);
            verify(ctx,temp);
            File target=new File(dir,"TakaBook-"+versionCode+".apk");
            Files.move(temp.toPath(),target.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            return target;
        }finally{temp.delete();}
    }
}
