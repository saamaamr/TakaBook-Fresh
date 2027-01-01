package app.takabook.fresh;

import static app.takabook.fresh.Ledger.*;
import android.content.Context;
import android.security.keystore.*;
import android.util.AtomicFile;
import java.io.*;
import java.security.KeyStore;
import java.util.zip.GZIPOutputStream;
import javax.crypto.*;
import org.json.JSONObject;

final class Vault {
    private final AtomicFile file;
    private final SecretKey key;
    Vault(Context c)throws Exception{
        File f=new File(c.getNoBackupFilesDir(),"ledger-2");
        file=new AtomicFile(f);
        KeyStore keys=KeyStore.getInstance("AndroidKeyStore");keys.load(null);
        String alias="ledger-aes-v2";
        if(!keys.containsAlias(alias)){
            if(f.exists())throw new IOException("Missing key");
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
            gen.generateKey();
        }
        key=(SecretKey)keys.getKey(alias,null);
    }
    JSONObject open()throws Exception{
        try{return decrypt(file.readFully(),key);}
        catch(FileNotFoundException e){return obj("book",blank(),"rev",-1);}
    }
    void save(JSONObject value)throws Exception{
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        GZIPOutputStream gz=new GZIPOutputStream(buf);
        gz.write(value.toString().getBytes("UTF-8"));gz.close();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key);
        if(c.getIV().length!=12)throw new IOException("Invalid IV");
        byte[] ciphertext=c.doFinal(buf.toByteArray());
        FileOutputStream stream=file.startWrite();
        try{stream.write(c.getIV());stream.write(ciphertext);file.finishWrite(stream);}
        catch(Exception e){file.failWrite(stream);throw e;}
    }
}
