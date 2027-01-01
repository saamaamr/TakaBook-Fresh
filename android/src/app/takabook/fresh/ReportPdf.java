package app.takabook.fresh;

import android.graphics.*;
import android.graphics.pdf.PdfDocument;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import java.io.*;
import java.text.DateFormatSymbols;
import java.util.*;
import java.util.regex.Pattern;

/** A4, in PostScript points. The same header and column labels repeat on continuation pages. */
final class ReportPdf {
    private static final int INK=0xff172634, SUB=0xff53687b, TEAL=0xff087c67, RED=0xffb32e40,
        LINE=0xffe0e8ec, TINT=0xfff3f7f9, LEFT=36, RIGHT=559, BOTTOM=780, TOTAL_HEIGHT=26;
    private static final int DESCRIPTION_X=118, DESCRIPTION_WIDTH=172, AMOUNT_WIDTH=78,
        EXPENSE_RIGHT=375, INCOME_RIGHT=462, TRANSFER_RIGHT=549;
    private final Paint brush=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint names=new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private static final Pattern CONTROLS=Pattern.compile("[\\p{Cntrl}\\p{Zl}\\p{Zp}\\u202A-\\u202E\\u2066-\\u2069]");
    private final PdfDocument doc=new PdfDocument();
    private PdfDocument.Page page;
    private Canvas canvas;
    private int y, number;

    void write(ReportShare report,OutputStream out)throws IOException{
        try{
            try{
                start(report);
                overview(report);
                if(report.annual||report.detailed)cashFlow(report);
                byCategory(report,false);
                if(report.detailed){
                    byCategory(report,true);
                    transactions(report);
                }
            }finally{finish();}
            doc.writeTo(out);
        }finally{doc.close();}
    }
    private void finish(){
        if(page!=null){doc.finishPage(page);page=null;}
    }
    private void text(String value,int x,int baseline,int size,int color,boolean bold,int width,boolean right){
        brush.setColor(color);
        brush.setTypeface(bold?Typeface.DEFAULT_BOLD:Typeface.DEFAULT);
        brush.setTextSize(size);
        brush.setTextAlign(right?Paint.Align.RIGHT:Paint.Align.LEFT);
        float length=brush.measureText(value);
        if(length>width)brush.setTextSize(size*width/length);
        canvas.drawText(value,x,baseline,brush);
    }
    private void box(float x,float top,float w,float h,int radius,int color){
        brush.setColor(color);canvas.drawRoundRect(x,top,x+w,top+h,radius,radius,brush);
    }
    private void line(int at){box(LEFT,at,RIGHT-LEFT,.7f,0,LINE);}
    private int totalRow(String label,int inset){
        if(inset!=0)box(LEFT,y,RIGHT-LEFT,TOTAL_HEIGHT,0,TINT);
        box(LEFT,y,RIGHT-LEFT,1,0,TEAL);
        int baseline=y+17;
        text(label,LEFT+inset,baseline,11,INK,true,180,false);
        y+=TOTAL_HEIGHT;
        return baseline;
    }
    private void start(ReportShare report){
        finish();
        page=doc.startPage(new PdfDocument.PageInfo.Builder(595,842,++number).create());
        canvas=page.getCanvas();
        box(LEFT,32,23,23,6,TEAL);
        box(41,39,13,10,2,Color.WHITE);
        box(48,42,7,4,1,TEAL);
        text("TakaBook",67,49,16,INK,true,110,false);
        if(report.detailed)text("Detailed report",155,49,11,TEAL,true,110,false);
        text(report.title,RIGHT,49,16,INK,true,300,true);
        line(69);line(794);
        text("Amounts in "+report.currency.code+"   ·   Transfers are excluded from net cash flow.",LEFT,815,9,SUB,false,420,false);
        text("Page "+number,RIGHT,815,9,SUB,true,80,true);
        y=88;
    }
    private void overview(ReportShare report){
        box(LEFT,y,RIGHT-LEFT,66,10,report.net<0?RED:TEAL);
        text("Net cash flow",52,y+38,14,Color.WHITE,true,128,false);
        text(report.currency.money(report.net),543,y+42,26,Color.WHITE,true,346,true);
        String[] titles={"Income","Expenses","Transfers"};
        long[] totals={report.income,report.expenses,report.transfers};
        for(int i=0;i<3;i++){
            int x=LEFT+i*177;
            text(titles[i],x,y+92,10,SUB,false,165,false);
            text(report.currency.money(totals[i]),x,y+113,15,INK,true,165,false);
        }
        line(y+130);y+=150;
    }
    private void flowHeader(ReportShare report,int[] edges){
        text(report.annual?"Monthly cash flow":"Daily cash flow",LEFT,y+12,15,INK,true,300,false);
        y+=26;
        box(LEFT,y,RIGHT-LEFT,24,4,TINT);
        text(report.annual?"Month":"Day",46,y+16,10,SUB,true,80,false);
        String[] labels={"Income","Expenses","Transfers","Net cash flow"};
        for(int i=0;i<labels.length;i++)text(labels[i],edges[i],y+16,10,SUB,true,96,true);
        y+=24;
    }
    private void cashFlow(ReportShare report){
        int[] edges={231,335,439,549};
        int width=96;
        // Leave room for the pie and its key below all twelve months on a summary page.
        boolean compact=report.annual&&!report.detailed;
        int rowHeight=compact?16:24;
        Map<String,long[]> rows=new LinkedHashMap<>();
        if(report.annual){
            String[] months=new DateFormatSymbols(Locale.US).getMonths();
            for(int i=0;i<12;i++)rows.put(months[i],report.months[i]);
        }else{
            for(Map.Entry<String,long[]> day:report.days.entrySet())
                rows.put(Ledger.format(Ledger.calendar(day.getKey()).getTime(),"d MMM"),day.getValue());
        }
        flowHeader(report,edges);
        if(rows.isEmpty()){text("No transactions recorded",46,y+16,11,SUB,false,400,false);y+=24;}
        int remaining=rows.size();
        for(Map.Entry<String,long[]> row:rows.entrySet()){
            int reserve=--remaining==0?TOTAL_HEIGHT:0;
            if(y+rowHeight+reserve>BOTTOM){start(report);flowHeader(report,edges);}
            long[] values=row.getValue();
            long net=values[0]-values[1];
            int baseline=y+rowHeight/2+4;
            text(row.getKey(),46,baseline,11,INK,false,80,false);
            for(int i=0;i<edges.length-1;i++)text(report.currency.money(values[i]),edges[i],baseline,11,INK,false,width,true);
            text(report.currency.money(net),edges[edges.length-1],baseline,11,net<0?RED:net==0?SUB:TEAL,true,width,true);
            y+=rowHeight;line(y);
        }
        int baseline=totalRow("Total",10);
        long[] totals={report.income,report.expenses,report.transfers,report.net};
        for(int i=0;i<edges.length;i++){
            int tone=i==3?(report.net<0?RED:TEAL):INK;
            text(report.currency.money(totals[i]),edges[i],baseline,11,tone,true,width,true);
        }
        y+=compact?14:22;
    }
    private void categoryHeader(boolean income,boolean pie){
        text(income?"Income by category":"Expenses by category",LEFT,y+12,15,INK,true,320,false);
        if(pie)text("Share",418,y+12,10,SUB,true,52,true);
        text("Amount",RIGHT,y+12,10,SUB,true,100,true);
        y+=25;line(y);
    }
    private void expensePie(ReportShare report,List<Map.Entry<String,Long>> rows){
        // Keep the full, sorted category list as the key, even beyond the first page.
        long[] amounts=new long[rows.size()];
        for(int i=0;i<amounts.length;i++)amounts[i]=rows.get(i).getValue();
        boolean compact=report.annual&&!report.detailed;
        int rowHeight=compact?17:23;
        int diameter=Math.min(126,Math.max(84,rows.size()*rowHeight-14));
        if(y+25+diameter+14+TOTAL_HEIGHT>BOTTOM)start(report);
        categoryHeader(false,true);
        int left=LEFT+(138-diameter)/2,top=y+7;
        SpendingRing.drawPie(canvas,new RectF(left,top,left+diameter,top+diameter),amounts,report.expenses);
        int chartBottom=top+diameter+7;
        y+=Math.max(0,(diameter+14-rows.size()*rowHeight)/2);
        for(int i=0;i<rows.size();i++){
            String name=clean(rows.get(i).getKey());
            if(name.isEmpty())name="Uncategorized";
            int marker=chartBottom>0?188:LEFT;
            StaticLayout layout=StaticLayout.Builder.obtain(name,0,name.length(),names,350-marker)
                .setIncludePad(false).build();
            int height=Math.max(rowHeight,layout.getHeight()+(compact?2:4));
            int reserve=i==rows.size()-1?TOTAL_HEIGHT:0;
            if(y+height+reserve>BOTTOM){
                start(report);categoryHeader(false,true);
                chartBottom=0;marker=LEFT;
            }
            int middle=y+height/2;
            box(marker,middle-4,8,8,2,SpendingRing.colorAt(i));
            canvas.save();
            canvas.translate(marker+14,y+(height-layout.getHeight())/2);
            layout.draw(canvas);canvas.restore();
            double percent=100d*amounts[i]/report.expenses;
            String share=percent>0&&percent<.1?"<0.1%":String.format(Locale.US,"%.1f%%",percent);
            text(share,418,middle+4,10,SUB,false,46,true);
            text(report.currency.money(amounts[i]),RIGHT,middle+4,11,INK,true,130,true);
            y+=height;
        }
        y=Math.max(y,chartBottom);
    }
    private void byCategory(ReportShare report,boolean income){
        names.setTextSize(11);names.setColor(INK);
        long total=income?report.income:report.expenses;
        List<Map.Entry<String,Long>> rows=new ArrayList<>((income?report.incomeCategories:report.categories).entrySet());
        rows.sort(Map.Entry.<String,Long>comparingByValue(Comparator.reverseOrder())
            .thenComparing(Map.Entry.comparingByKey()));
        if(rows.isEmpty()){
            if(y+56+TOTAL_HEIGHT>BOTTOM)start(report);
            categoryHeader(income,false);
            text(income?"No income recorded":"No expenses recorded",LEFT,y+21,11,SUB,false,400,false);
            y+=31;
        }else if(!income&&total>0)expensePie(report,rows);
        else categoryBars(report,rows,income,total);
        int baseline=totalRow(income?"Total income":"Total expenses",0);
        text(report.currency.money(total),RIGHT,baseline,11,INK,true,165,true);
        y+=20;
    }
    private void categoryBars(ReportShare report,List<Map.Entry<String,Long>> rows,boolean income,long total){
        boolean first=true;
        for(int i=0;i<rows.size();i++){
            Map.Entry<String,Long> row=rows.get(i);
            // Wrap names using Android's text shaper, including Bengali and right-to-left scripts.
            String name=clean(row.getKey());
            if(name.isEmpty())name="Uncategorized";
            StaticLayout layout=StaticLayout.Builder.obtain(name,0,name.length(),names,340).build();
            int height=Math.max(31,layout.getHeight()+15);
            int reserve=i==rows.size()-1?TOTAL_HEIGHT:0;
            if(y+height+(first?25:0)+reserve>BOTTOM){start(report);first=true;}
            if(first){categoryHeader(income,false);first=false;}
            canvas.save();
            canvas.translate(LEFT,y+5);layout.draw(canvas);canvas.restore();
            long value=row.getValue();
            text(report.currency.money(value),RIGHT,y+17,11,INK,true,165,true);
            if(total>0&&value>0){
                float width=340*Math.min(1f,(float)value/total);
                box(LEFT,y+height-7,340,3,1,LINE);
                box(LEFT,y+height-7,width,3,1,TEAL);
            }
            y+=height;
        }
    }
    private static String clean(String label){
        return CONTROLS.matcher(label).replaceAll(" ").trim();
    }
    private void transactionHeader(){
        text("Transactions",LEFT,y+12,15,INK,true,320,false);
        y+=26;
        box(LEFT,y,RIGHT-LEFT,24,4,TINT);
        text("Date",46,y+16,10,SUB,true,67,false);
        text("Description / category",DESCRIPTION_X,y+16,10,SUB,true,DESCRIPTION_WIDTH,false);
        text("Expense",EXPENSE_RIGHT,y+16,10,SUB,true,AMOUNT_WIDTH,true);
        text("Income",INCOME_RIGHT,y+16,10,SUB,true,AMOUNT_WIDTH,true);
        text("Transfer",TRANSFER_RIGHT,y+16,10,SUB,true,AMOUNT_WIDTH,true);
        y+=24;
    }
    private StaticLayout transactionLabel(ReportShare.Entry e){
        String title=clean(e.description),cat=clean(e.category);
        if(title.isEmpty()){title=cat.isEmpty()?"Uncategorized":cat;cat="";}
        SpannableString label=new SpannableString(cat.isEmpty()?title:title+"\n"+cat);
        if(!cat.isEmpty()){
            int offset=title.length()+1;
            label.setSpan(new ForegroundColorSpan(SUB),offset,label.length(),Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            label.setSpan(new RelativeSizeSpan(.9f),offset,label.length(),Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return StaticLayout.Builder.obtain(label,0,label.length(),names,DESCRIPTION_WIDTH).build();
    }
    private void transactions(ReportShare report){
        names.setTextSize(10);names.setColor(INK);
        if(report.entries.isEmpty()){
            if(y+78+TOTAL_HEIGHT>BOTTOM)start(report);
            transactionHeader();
            text("No transactions recorded",46,y+18,11,SUB,false,400,false);
            y+=28;
        }
        boolean first=true;
        for(int i=0;i<report.entries.size();i++){
            ReportShare.Entry e=report.entries.get(i);
            StaticLayout layout=transactionLabel(e);
            int height=Math.max(25,layout.getHeight()+10);
            // Keep the total with the last entry, even if it spans pages.
            int limit=BOTTOM-(i==report.entries.size()-1?TOTAL_HEIGHT:0);
            if(y+height+(first?50:0)>limit){start(report);first=true;}
            if(first){transactionHeader();first=false;}
            text(e.date,46,y+16,10,INK,false,66,false);
            boolean income=e.type.equals("income"),expense=e.type.equals("expense");
            int color=income?TEAL:expense?RED:INK;
            int amountX=expense?EXPENSE_RIGHT:income?INCOME_RIGHT:TRANSFER_RIGHT;
            text(report.currency.money(e.cents),amountX,y+16,10,color,true,AMOUNT_WIDTH,true);
            // Imported descriptions can be longer than one page. Split at line boundaries
            // without repeating a date or amount that might look like a second transaction.
            int line=0;
            do{
                int top=layout.getLineTop(line);
                do{line++;}while(line<layout.getLineCount()&&y+10+layout.getLineBottom(line)-top<=limit);
                int h=layout.getLineBottom(line-1)-top;
                canvas.save();
                canvas.clipRect(DESCRIPTION_X,y+5,DESCRIPTION_X+DESCRIPTION_WIDTH,y+5+h);
                canvas.translate(DESCRIPTION_X,y+5-top);
                layout.draw(canvas);
                canvas.restore();
                if(line<layout.getLineCount()){
                    start(report);transactionHeader();
                    text("Continued",46,y+16,10,SUB,false,66,false);
                }else{
                    y+=Math.max(25,h+10);line(y);
                }
            }while(line<layout.getLineCount());
        }
        int baseline=totalRow("Total",10);
        text(report.currency.money(report.expenses),EXPENSE_RIGHT,baseline,10,RED,true,AMOUNT_WIDTH,true);
        text(report.currency.money(report.income),INCOME_RIGHT,baseline,10,TEAL,true,AMOUNT_WIDTH,true);
        text(report.currency.money(report.transfers),TRANSFER_RIGHT,baseline,10,INK,true,AMOUNT_WIDTH,true);
    }
}
