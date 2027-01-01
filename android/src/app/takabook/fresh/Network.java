package app.takabook.fresh;

import static app.takabook.fresh.Ledger.*;
import org.json.JSONObject;
import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

class Network {
    static final class Failure extends IOException {
        final int status;
        Failure(int status){super("HTTP "+status);this.status=status;}
    }
    static boolean compatible(String old,String next){return old.isEmpty()||old.equals(next);}
    JSONObject request(String endpoint,String method,JSONObject identity,JSONObject body)throws Exception{
        HttpsURLConnection con=(HttpsURLConnection)new URL(BuildConfig.TAKABOOK_ORIGIN+"/mobile/"+endpoint).openConnection();
        try{
            con.setInstanceFollowRedirects(false);
            con.setUseCaches(false);
            con.setConnectTimeout(12000);con.setReadTimeout(22000);
            con.setRequestMethod(method);
            con.setRequestProperty("Accept","application/json");
            if(endpoint.startsWith("book"))con.setRequestProperty("X-TakaBook-Currency","1");
            if(identity!=null){
                con.setRequestProperty("X-Device",s(identity,"token"));
                con.setRequestProperty("X-Book",s(identity,"owner"));
            }
            if(body!=null){
                byte[] bytes=body.toString().getBytes("UTF-8");
                con.setDoOutput(true);
                con.setFixedLengthStreamingMode(bytes.length);
                con.setRequestProperty("Content-Type","application/json");
                OutputStream out=con.getOutputStream();
                try{out.write(bytes);}finally{out.close();}
            }
            int status=con.getResponseCode();
            if(status!=200)throw new Failure(status);
            if(con.getContentType()==null||!con.getContentType().startsWith("application/json"))throw new Failure(502);
            JSONObject response=parse(new String(read(con.getInputStream(),8100000),"UTF-8"));
            if(identity!=null&&endpoint.startsWith("book")&&(!s(response,"owner").equals(s(identity,"owner"))||response.optLong("rev",-1)<0))
                throw new Failure(403);
            return response;
        }finally{con.disconnect();}
    }
    String googleChallenge()throws Exception{
        String nonce=s(request("google-challenge","POST",null,obj()),"nonce");
        if(!nonce.matches("[a-f0-9]{64}"))throw new Failure(502);
        return nonce;
    }
    JSONObject google(String credential)throws Exception{
        if(credential==null||credential.isEmpty()||credential.length()>16000)throw new Failure(401);
        return device(request("google","POST",null,obj("credential",credential)));
    }
    JSONObject pair(String code)throws Exception{
        return device(request("pair","POST",null,obj("code",code)));
    }
    private JSONObject device(JSONObject response)throws Exception{
        if(!s(response,"owner").startsWith("u:cf:")||!s(response,"token").matches("[0-9a-f]{64}"))throw new Failure(403);
        return response;
    }
    // A caller commits this result only if no local edit was made during the request.
    JSONObject sync(JSONObject state,int prefer)throws Exception{
        JSONObject local=state.optJSONObject("book"),base=state.optJSONObject("base");
        long rev=state.optLong("rev",-1);
        JSONObject remote=request("book?rev="+rev,"GET",state,null);
        long current=remote.getLong("rev");
        if(current<rev)throw new Failure(409);
        JSONObject online=remote.optJSONObject("book");
        if(online==null&&current!=rev)throw new Failure(502);
        if(online!=null){
            if(!validCurrency(online))throw new Failure(502);
            if(base!=null){
                if(prefer!=0&&state.optLong("reviewRev",-1)!=current)prefer=0;
                // An established ledger cannot be relabelled by a phone that
                // began offline in a different currency, even if it is empty.
                if(current>0&&!unit(local).code.equals(unit(online).code)){
                    if(prefer!=2){
                        JSONObject conflict=copy(state);
                        set(conflict,"conflict","currency");
                        set(conflict,"onlineCurrency",unit(online).code);
                        set(conflict,"reviewRev",current);
                        return conflict;
                    }
                    local=online;
                }else try{local=merge(base,local,online,prefer);}
                catch(Conflict e){
                    JSONObject conflict=copy(state);
                    set(conflict,"conflict",e.getMessage());set(conflict,"reviewRev",current);
                    return conflict;
                }
                if(equal(local,online))base=null;
            }else local=online;
        }
        if(!validCurrency(local)||local.optJSONArray("rows")==null)throw new Failure(502);
        if(base!=null){
            JSONObject result=request("book","PUT",state,obj("book",local,"rev",current));
            if(result.getLong("rev")!=current+1)throw new Failure(502);
            current++;
        }
        if(current==rev&&base==null&&!state.has("base")&&!state.has("conflict")&&state.has("book"))return state;
        return obj("book",local,"owner",s(state,"owner"),"token",s(state,"token"),"rev",current,"at",System.currentTimeMillis());
    }
}
