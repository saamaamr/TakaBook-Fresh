package app.takabook.fresh;

import android.app.DatePickerDialog;
import android.app.TimePickerDialog;
import android.graphics.*;
import android.graphics.drawable.*;
import android.text.*;
import android.text.method.TransformationMethod;
import android.view.*;
import android.widget.*;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

import static app.takabook.fresh.Ledger.*;
import static app.takabook.fresh.TakaBookActivity.*;

/** Transaction controls for TakaBook Fresh. The form always holds the editable values. */
final class EntryControls {
    private final TakaBookActivity a;
    private final TakaBookActivity.Form form;
    private final EditText amount;
    private final TextView preview;
    private final ImageButton calculator;
    private final LinearLayout keypad;
    private final int color;
    private static final DateTimeFormatter DAY=DateTimeFormatter.ofPattern("EEEE\nd MMM yyyy",Locale.US);

    static void add(TakaBookActivity a,LinearLayout parent,TakaBookActivity.Form form,String value,String date,String time){
        EntryControls controls=new EntryControls(a,parent,form,value,false);
        controls.dateTime(parent,date,time);
    }

    static void addSplitAmount(TakaBookActivity a,LinearLayout parent,TakaBookActivity.Form form){
        new EntryControls(a,parent,form,"",true);
    }

    private EntryControls(TakaBookActivity a,LinearLayout parent,TakaBookActivity.Form form,String value,boolean split){
        this.a=a;
        this.form=form;
        color="expense".equals(form.type)?ROSE:"income".equals(form.type)?TEAL:INK;

        LinearLayout header=a.row(parent);
        a.gap(header,7);
        TextView title=a.label(header,split?"Amount for second category":"Amount ("+a.currency.symbol+")",14,INK,true);
        preview=a.label(header,"",13,DEEP,true);
        a.grow(preview);
        preview.setGravity(Gravity.END);
        preview.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);

        LinearLayout row=a.row(parent);
        a.gap(row,3);
        row.setBackground(a.shape(WHITE,13,BORDER));
        a.pad(row,4,2);
        a.pad(a.label(row,a.currency.symbol,a.currency.symbol.length()==1?23:17,color,true),7,0);
        amount=new EditText(a);
        if(split)form.part=amount;else form.amt=amount;
        amount.setId(View.generateViewId());
        title.setLabelFor(amount.getId());
        amount.setSingleLine(true);
        // Preserve paste and hardware input, but use only the calculator on screen.
        amount.setRawInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_FLAG_DECIMAL);
        amount.setShowSoftInputOnFocus(false);
        amount.setBackground(null);
        amount.setMinHeight(a.px(48));
        amount.setTextSize(25);
        amount.setTextColor(color);
        amount.setHintTextColor(GREY);
        amount.setHint(a.currency.placeholder);
        amount.setSelectAllOnFocus(true);
        amount.setTextDirection(View.TEXT_DIRECTION_LTR);
        a.pad(amount,2,4);
        row.addView(amount,0,-2);
        a.grow(amount);
        calculator=new ImageButton(a);
        calculator.setImageDrawable(new Glyph(a,22,Glyph.CALCULATOR));
        calculator.setScaleType(ImageView.ScaleType.CENTER);
        calculator.setContentDescription("Open calculator");
        calculator.setTooltipText("Calculator");
        calculator.setBackground(new InsetDrawable(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x21008775),a.shape(MINT,11,0),null),a.px(3)));
        row.addView(calculator,a.px(48),a.px(48));

        keypad=a.col(parent);
        keypad.setVisibility(View.GONE);
        keypad.setBackground(a.shape(BG,13,0));
        a.pad(keypad,3,3);
        a.gap(keypad,5);
        calculator.setOnClickListener(v->toggle(keypad.getVisibility()!=View.VISIBLE));
        amount.setOnFocusChangeListener((v,focused)->toggle(focused));
        // Done closes the pad without moving focus. A tap must work in that state too.
        amount.setOnClickListener(v->toggle(true));
        row.setOnClickListener(v->toggle(true));
        title.setOnClickListener(v->toggle(true));
        amount.addTextChangedListener(new ChangeWatcher(this::updatePreview));
        amount.setText(value);
        if(amount.hasFocus())toggle(true);
    }

    private void toggle(boolean open){
        if(open&&!amount.hasFocus()){amount.requestFocus();return;}
        if(open==(keypad.getVisibility()==View.VISIBLE))return;
        if(open){
            WindowCompat.getInsetsController(a.currentPanel().getWindow(),amount).hide(WindowInsetsCompat.Type.ime());
            if(keypad.getChildCount()==0){
                for(String[] line:new String[][]{
                    {"AC","(",")","⌫"},{"7","8","9","÷"},{"4","5","6","×"},
                    {"1","2","3","−"},{"0",".","%","+"},{"^","=","Done"}
                }){
                    LinearLayout row=a.row(keypad);
                    for(String key:line)addKey(row,key);
                }
            }
        }
        keypad.setVisibility(open?View.VISIBLE:View.GONE);
        if(open&&amount==form.part)keypad.post(()->{
            if(amount.hasFocus()&&keypad.isShown())
                keypad.requestRectangleOnScreen(new Rect(0,-amount.getHeight(),keypad.getWidth(),keypad.getHeight()),true);
        });
        calculator.setContentDescription(open?"Close calculator":"Open calculator");
        calculator.setTooltipText(open?"Close calculator":"Calculator");
        calculator.setImageDrawable(open?new HomeDesign(a).icon(R.drawable.tb_x,22,DEEP):new Glyph(a,22,Glyph.CALCULATOR));
    }

    private void addKey(LinearLayout row,String key){
        boolean done=key.equals("Done"),clear=key.equals("AC"),op="+−×÷^=()%⌫".contains(key);
        TextView button=a.btn(row,key,"",done?TEAL:clear?BLUSH:op?MINT:WHITE,done?WHITE:clear?ROSE:op?DEEP:INK);
        button.setTextSize(done||clear?15:19);
        button.setBackground(new InsetDrawable(button.getBackground(),a.px(2)));
        button.setMinHeight(a.px(48));
        a.pad(button,2,5);
        a.grow(button);
        if(done)((LinearLayout.LayoutParams)button.getLayoutParams()).weight=2;
        if(clear)button.setContentDescription("Clear amount");
        if(key.equals("⌫"))button.setContentDescription("Backspace");
        if(key.equals("("))button.setContentDescription("Open parenthesis");
        if(key.equals(")"))button.setContentDescription("Close parenthesis");
        if(key.equals("%"))button.setContentDescription("Percent");
        if(key.equals("^")){
            button.setContentDescription("Raise to a power");
            button.setTooltipText("Whole powers from −100 to 100");
        }
        if(key.equals("="))button.setContentDescription("Calculate result");
        button.setOnClickListener(v->press(key));
    }

    private static int unclosed(String value){
        int depth=0;
        for(int i=0;i<value.length();i++){
            if(value.charAt(i)=='(')depth++;
            if(value.charAt(i)==')')depth--;
        }
        return depth;
    }

    private static boolean hasDecimal(String text,int index,int step){
        for(int i=index;i>=0&&i<text.length();i+=step){
            if(text.charAt(i)=='.')return true;
            if(!Character.isDigit(text.charAt(i)))break;
        }
        return false;
    }

    private void press(String key){
        Editable input=amount.getText();
        int start=Math.max(0,Math.min(amount.getSelectionStart(),amount.getSelectionEnd()));
        int end=Math.max(start,Math.max(amount.getSelectionStart(),amount.getSelectionEnd()));
        if(key.equals("AC")){input.clear();return;}
        if(key.equals("=")||key.equals("Done")){
            boolean done=key.equals("Done");
            try{
                long result=a.currency.calc(a.value(amount));
                if(done&&result<=0){message("Enter a positive amount",ROSE);return;}
                amount.setText(a.currency.text(result));
                amount.setSelection(amount.length());
                if(done)toggle(false);
            }catch(ArithmeticException|IllegalArgumentException e){message(error(e),ROSE);}
            return;
        }
        if(key.equals("⌫")){
            if(start==end&&start>0)start=Character.offsetByCodePoints(input,start,-1);
            key="";
        }else{
            int previous=start;
            while(previous>0&&Character.isWhitespace(input.charAt(previous-1)))previous--;
            String left=input.subSequence(0,previous).toString();
            String right=input.subSequence(end,input.length()).toString().trim();
            char before=left.isEmpty()?0:left.charAt(left.length()-1);
            boolean grouped=before==')'||before=='%';
            boolean number=Character.isDigit(before)||before=='.';
            if("+−×÷^".contains(key)){
                boolean negativePower=before=='^'&&key.equals("−");
                if(!negativePower&&"+−-×x*÷/^".indexOf(before)>=0){
                    start=left.length()-1;
                    if(!key.equals("−")&&(left.endsWith("^−")||left.endsWith("^-")))start--;
                    before=start==0?0:left.charAt(start-1);
                }
                if((before==0||before=='(')&&!key.equals("−"))return;
            }else if(key.equals("(")){
                if(number||grouped)key="×(";
            }else if(key.equals(")")){
                if((!number&&!grouped)||unclosed(left)<=0)return;
            }else if(key.equals("%")){
                if((!number&&before!=')')||right.startsWith("%"))return;
            }else{
                if(key.equals(".")){
                    if(hasDecimal(left,left.length()-1,-1)||hasDecimal(right,0,1))return;
                    if(!number)key="0.";
                }
                if(grouped)key="×"+key;
            }
            if(input.length()-(end-start)+key.length()>100){message("Calculation too long",ROSE);return;}
        }
        input.replace(start,end,key);
        amount.setSelection(start+key.length());
    }

    private void message(String value,int tint){
        preview.setTextColor(tint);
        preview.setText(value);
    }
    private String error(Exception e){
        if(unclosed(a.value(amount))!=0)return "Check parentheses";
        if(e instanceof ArithmeticException)return "Check divisor or amount";
        return "Check amount · "+Math.max(2,a.currency.digits)+" decimals max";
    }
    private void updatePreview(){
        String value=a.value(amount);
        if(value.isEmpty()){message("",DEEP);return;}
        try{
            long result=a.currency.calc(value);
            boolean showResult=value.matches(".*[+−×x*÷/()%^\\-].*")||a.currency.digits==0&&value.contains(".");
            message(result<=0?"Enter a positive amount":showResult?"= "+a.currency.money(result):"",result<=0?ROSE:DEEP);
        }catch(ArithmeticException|IllegalArgumentException e){
            if(value.endsWith("^")||value.endsWith("^−")||value.endsWith("^-"))message("Whole power · −100 to 100",GREY);
            else if(value.matches(".*[+−×x*÷/(\\-]"))message("Enter the next number",GREY);
            else if(unclosed(value)>0)message("Close with )",GREY);
            else message(error(e),ROSE);
        }
    }

    private TextView dateButton(LinearLayout row,String value,String description){
        TextView b=a.link(row,value,"");
        b.setContentDescription(description);
        b.setMinWidth(a.px(48));
        b.setMinHeight(a.px(48));
        a.pad(b,2,4);
        return b;
    }

    private void dateTime(LinearLayout parent,String date,String time){
        if(form.plan)a.gap(a.label(parent,"Next due date",14,INK,true),7);
        LinearLayout group=a.col(parent);
        a.gap(group,6);
        group.setBackground(a.shape(BG,12,0));
        LinearLayout days=a.row(group);
        TextView prev=dateButton(days,"‹","Previous entry day");
        form.date=dateButton(days,date,"Choose entry date");
        a.grow(form.date);
        form.date.setTextSize(13);
        form.date.setTransformationMethod(new TransformationMethod(){
            @Override public CharSequence getTransformation(CharSequence value,View view){
                return LocalDate.parse(value).format(DAY);
            }
            @Override public void onFocusChanged(View v,CharSequence s,boolean gain,int direction,Rect old){}
        });
        form.date.setCompoundDrawables(new HomeDesign(a).icon(R.drawable.tb_calendar,16,TEAL),null,null,null);
        form.date.setCompoundDrawablePadding(a.px(2));
        form.date.setOnClickListener(v->chooseDay());
        TextView next=dateButton(days,"›","Next entry day");
        prev.setTextSize(24);
        next.setTextSize(24);
        prev.setOnClickListener(v->form.date.setText(day().minusDays(1).toString()));
        next.setOnClickListener(v->form.date.setText(day().plusDays(1).toString()));
        boolean narrow=a.getResources().getConfiguration().screenWidthDp/a.getResources().getConfiguration().fontScale<380;
        LinearLayout tools=narrow?a.row(group):days;
        TextView today=dateButton(tools,"Today","Return to today");
        today.setTextSize(13);
        today.setOnClickListener(v->form.date.setText(today()));
        form.time=dateButton(tools,time.matches("([01]\\d|2[0-3]):[0-5]\\d")?time:"00:00","Choose entry time");
        form.time.setTextSize(13);
        form.time.setBackground(new InsetDrawable(a.shape(MINT,10,0),a.px(3),a.px(6),a.px(3),a.px(6)));
        form.time.setCompoundDrawables(new Glyph(a,16,Glyph.CLOCK),null,null,null);
        form.time.setCompoundDrawablePadding(a.px(4));
        a.pad(form.time,9,4);
        form.time.setOnClickListener(v->chooseTime());
        if(narrow){a.grow(today);a.grow(form.time);}
        Runnable refresh=()->{
            LocalDate current=day();
            prev.setEnabled(current.isAfter(LocalDate.of(1900,1,1)));
            next.setEnabled(current.isBefore(LocalDate.of(2100,12,31)));
            prev.setAlpha(prev.isEnabled()?1f:.35f);
            next.setAlpha(next.isEnabled()?1f:.35f);
            if(android.os.Build.VERSION.SDK_INT>=30){
                form.date.setStateDescription(current.format(DAY));
                form.time.setStateDescription(form.time.getText());
            }
        };
        form.date.addTextChangedListener(new ChangeWatcher(refresh));
        form.time.addTextChangedListener(new ChangeWatcher(refresh));
        refresh.run();
    }

    private LocalDate day(){return LocalDate.parse(form.date.getText());}

    private void chooseDay(){
        LocalDate current=day();
        DatePickerDialog picker=new DatePickerDialog(a,(v,y,m,d)->form.date.setText(LocalDate.of(y,m+1,d).toString()),
            current.getYear(),current.getMonthValue()-1,current.getDayOfMonth());
        picker.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        picker.show();
    }

    private void chooseTime(){
        LocalTime current=LocalTime.parse(form.time.getText());
        TimePickerDialog picker=new TimePickerDialog(a,(v,h,m)->form.time.setText(String.format(Locale.US,"%02d:%02d",h,m)),
            current.getHour(),current.getMinute(),android.text.format.DateFormat.is24HourFormat(a));
        picker.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        picker.show();
    }

    private static final class ChangeWatcher implements TextWatcher {
        private final Runnable callback;
        ChangeWatcher(Runnable callback){this.callback=callback;}
        public void beforeTextChanged(CharSequence s,int start,int count,int after){}
        public void onTextChanged(CharSequence s,int start,int before,int count){}
        public void afterTextChanged(Editable s){callback.run();}
    }

    private static final class Glyph extends Drawable {
        static final int CALCULATOR=1,CLOCK=2;
        private final int type;
        private final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        Glyph(TakaBookActivity a,int size,int type){
            this.type=type;
            setBounds(0,0,a.px(size),a.px(size));
            pen.setStyle(Paint.Style.STROKE);
            pen.setStrokeCap(Paint.Cap.ROUND);
            pen.setStrokeWidth(1.9f);
            pen.setColor(DEEP);
        }
        @Override public int getIntrinsicWidth(){return getBounds().width();}
        @Override public int getIntrinsicHeight(){return getBounds().height();}
        @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
        @Override public void setAlpha(int alpha){pen.setAlpha(alpha);}
        @Override public void setColorFilter(ColorFilter filter){pen.setColorFilter(filter);}
        @Override public void draw(Canvas canvas){
            Rect b=getBounds();
            canvas.save();
            canvas.translate(b.left,b.top);
            canvas.scale(b.width()/24f,b.height()/24f);
            if(type==CLOCK){
                canvas.drawCircle(12,12,9.5f,pen);
                canvas.drawLine(12,7,12,12,pen);
                canvas.drawLine(12,12,15.5f,14,pen);
            }else{
                canvas.drawRoundRect(4,2,20,22,3,3,pen);
                canvas.drawLine(8,7,16,7,pen);
                for(int x=8;x<=16;x+=4)for(int y=11;y<=17;y+=3)canvas.drawPoint(x,y,pen);
            }
            canvas.restore();
        }
    }
}
