package app.takabook.fresh;

import static app.takabook.fresh.Ledger.*;
import android.content.*;
import android.net.Uri;
import androidx.core.content.FileProvider;
import java.io.*;
import java.util.*;
import org.json.JSONObject;

/** Capture the selected period and PDF scope without retaining the ledger. */
final class ReportShare {
    final String period, title, summary;
    final Ledger.Unit currency;
    final boolean annual, detailed;
    final long income, expenses, net, transfers;
    final long[][] months=new long[12][3];
    final Map<String,long[]> days=new TreeMap<>();
    final Map<String,Long> categories=new LinkedHashMap<>();
    final Map<String,Long> incomeCategories=new LinkedHashMap<>();
    final List<Entry> entries=new ArrayList<>();

    // Transfer labels can contain the names of both accounts. Discard them at the boundary.
    static final class Entry {
        final String date,type,description,category;
        final long cents;
        Entry(String date,String type,String category,String sub,long cents){
            this.date=date;
            this.type=type;
            this.cents=cents;
            boolean transfer=type.equals("transfer");
            description=transfer?"Transfer":sub.trim().isEmpty()?category:sub;
            this.category=transfer||description.equals(category)?"":category;
        }
    }

    ReportShare(JSONObject book,String period){
        this(book,period,false);
    }
    ReportShare(JSONObject book,String period,boolean detailed){
        currency=unit(book);
        this.period=period;
        this.detailed=detailed;
        annual=period.length()==4;
        title=annual?period:format(calendar(period+"-01").getTime(),"MMMM yyyy");
        long[] t=totals(book,period);
        income=t[0];expenses=t[1];net=income-expenses;transfers=t[2];
        summary="TakaBook · "+title+"\nIncome  "+currency.money(income)+"\nExpenses  "+currency.money(expenses)
            +"\nNet cash flow  "+currency.money(net)+"\nTransfers  "+currency.money(transfers);
        List<JSONObject> rows=items(book,"rows");
        rows.removeIf(r->!s(r,"d").startsWith(period));
        if(detailed)rows.sort(Comparator.comparing((JSONObject r)->s(r,"d")).thenComparing(r->s(r,"time")));
        for(JSONObject row:rows){
            String date=s(row,"d"),type=s(row,"type");
            long cents=amount(row);
            int column=type.equals("income")?0:type.equals("expense")?1:2;
            if(annual)months[Integer.parseInt(date.substring(5,7))-1][column]+=cents;
            else if(detailed)days.computeIfAbsent(date,d->new long[3])[column]+=cents;
            if(type.equals("expense"))categories.merge(s(row,"cat"),cents,Long::sum);
            if(detailed&&type.equals("income"))incomeCategories.merge(s(row,"cat"),cents,Long::sum);
            if(detailed)entries.add(new Entry(date,type,s(row,"cat"),s(row,"sub"),cents));
        }
    }
    Intent textIntent(){
        return new Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT,"TakaBook · "+title).putExtra(Intent.EXTRA_TEXT,summary);
    }
    void writePdf(OutputStream out)throws IOException{new ReportPdf().write(this,out);}
    Intent pdfIntent(Context context)throws IOException{
        File dir=new File(context.getCacheDir(),"shared-reports");
        if(!dir.mkdirs()&&!dir.isDirectory())throw new IOException("Report cache unavailable");
        File[] previous=dir.listFiles();
        long cutoff=System.currentTimeMillis()-86400000L;
        if(previous!=null)for(File old:previous)if(old.isFile()&&old.lastModified()<cutoff)old.delete();
        // Unique URIs keep a recipient of an older report from opening a later export.
        String name="TakaBook-"+period+(detailed?"-detailed":"");
        File file=File.createTempFile(name+"-",".pdf",dir);
        try{
            try(OutputStream out=new BufferedOutputStream(new FileOutputStream(file))){writePdf(out);}
            Uri uri=FileProvider.getUriForFile(context,context.getPackageName()+".reports",file,name+".pdf");
            Intent send=new Intent(Intent.ACTION_SEND).setType("application/pdf")
                .putExtra(Intent.EXTRA_SUBJECT,"TakaBook · "+title+(detailed?" · Detailed":""))
                .putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri(name,uri));
            return send;
        }catch(IOException|RuntimeException e){file.delete();throw e;}
    }
}
