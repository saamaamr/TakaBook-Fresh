package app.takabook.fresh;

import static app.takabook.fresh.Ledger.*;
import android.app.*;
import android.content.*;
import android.os.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import java.io.OutputStream;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.json.*;

public final class TakaBookActivity extends Activity {
    static final int INK=0xff152934, GREY=0xff556b76, TEAL=0xff00725f, DEEP=0xff005a50, WHITE=0xffffffff,
        BG=0xfff2f6f6, MINT=0xffddf4ed, ROSE=0xffaf3848, BLUSH=0xffffedee, BORDER=0xffd8e4e5;
    private Store store;
    private UpdatePanel updates;
    private JSONObject book;
    Ledger.Unit currency=unit(null);
    private LinearLayout page,root,results;
    private LinearLayout dailyCard;
    // An empty selection follows the phone's local day, including after midnight.
    private String selectedDay="",renderedToday="";
    private static final DateTimeFormatter DAY_LABEL=DateTimeFormatter.ofPattern("EEE, d MMM yyyy",Locale.US);
    private final HomeDesign dashboard=new HomeDesign(this);
    private TextView badge;
    private ScrollView scroll;
    private AlertDialog dialog;
    private String tab="Home", month=today().substring(0,7), search="", filter="",quick="",historyAccount="";
    private boolean active,all=false,first=true;
    private int limit=50;
    private static final String MASK_BALANCES="mask_account_balances";
    private boolean maskBalances;
    private GoogleLogin login;
    private String loginMessage="";
    private boolean linking;
    private static final String USED_OFFLINE="used_offline";
    private final Handler timer=new Handler(Looper.getMainLooper());
    private final Runnable tick=new Runnable(){public void run(){
        if(!active)return;
        if(dailyCard!=null&&!editing()&&!today().equals(renderedToday))renderDay();
        if(!linking&&login==null&&store.paired()&&!store.busy&&store.state!=null&&!store.needsLogin&&!store.conflict())sync(null,0);
        else if(book!=store.book()&&!editing())draw();
        timer.postDelayed(this,12000);
    }};
    @Override protected void onCreate(Bundle in){
        super.onCreate(in);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setStatusBarColor(DEEP);
        getWindow().setNavigationBarColor(DEEP);
        maskBalances=getPreferences(MODE_PRIVATE).getBoolean(MASK_BALANCES,false);
        Ledger.loadHousehold(()->getResources().openRawResource(R.raw.household));
        Ledger.loadFreshDefaults(()->getResources().openRawResource(R.raw.international),
            ()->getResources().openRawResource(R.raw.starter_accounts));
        store=Store.get(this);
        updates=new UpdatePanel(this,store,in);
        quick=Routes.forAction(getIntent().getAction());
        if(in!=null){tab=in.getString("tab","Home");month=in.getString("month",month);historyAccount=in.getString("account","");all=in.getBoolean("all",false);first=false;quick="";}
        if(in!=null){selectedDay=in.getString("selectedDay","");quick=in.getString("queuedEntry","");}
        root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(DEEP);
        root.setFitsSystemWindows(true);
        setContentView(root);
        if(store.state!=null)draw();
        else {
            TextView wait=label(root,"TakaBook",30,WHITE,true);wait.setGravity(Gravity.CENTER);grow(wait);
            sync(null,0);
        }
    }
    @Override protected void onSaveInstanceState(Bundle state){
        updates.save(state);
        state.putString("selectedDay",selectedDay);
        state.putString("queuedEntry",quick);
        state.putString("tab",tab);state.putString("month",month);state.putString("account",historyAccount);state.putBoolean("all",all);super.onSaveInstanceState(state);
    }
    @Override protected void onNewIntent(Intent in){super.onNewIntent(in);setIntent(in);quick=Routes.forAction(in.getAction());if(book!=null&&!editing())draw();}
    @Override protected void onResume(){
        super.onResume();active=true;
        if(store.state!=null&&!editing()&&login==null&&!linking)draw();
        timer.postDelayed(tick,800);
        updates.resume();
    }
    @Override protected void onPause(){active=false;updates.pause();timer.removeCallbacks(tick);super.onPause();}
    @Override protected void onDestroy(){updates.destroy();if(login!=null)login.cancel();timer.removeCallbacksAndMessages(null);if(editing())dialog.dismiss();super.onDestroy();}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);
        if(request==UpdatePanel.NOTIFICATIONS)updates.onPermission();
    }
    @Override public void onBackPressed(){if(!tab.equals("Home"))go("Home");else super.onBackPressed();}
    boolean editing(){return dialog!=null&&dialog.isShowing();}
    void sync(final String code,final int prefer){
        if(code!=null&&store.busy){say("Sync in progress. Try again in a moment.");return;}
        store.run(code,prefer,new Runnable(){public void run(){
            if(isDestroyed()||isFinishing())return;
            dashboard.syncStatus(badge,store.status);
            if(!editing()&&(store.book()!=book||book==null||code!=null||prefer!=0||store.conflict()))draw();
            if("unlink".equals(code)&&!store.paired())GoogleLogin.clear(TakaBookActivity.this);
            if(code!=null||prefer!=0)say(store.status);
        }});
        dashboard.syncStatus(badge,store.status);
    }
    int px(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    void pad(View v,int h,int y){v.setPadding(px(h),px(y),px(h),px(y));}
    GradientDrawable shape(int color,int rad,int line){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(px(rad));if(line!=0)d.setStroke(px(1),line);return d;
    }
    void gap(View v,int top){
        LinearLayout.LayoutParams p=(LinearLayout.LayoutParams)v.getLayoutParams();p.topMargin=px(top);v.setLayoutParams(p);
    }
    void grow(View v){
        LinearLayout.LayoutParams p=(LinearLayout.LayoutParams)v.getLayoutParams();
        if(((LinearLayout)v.getParent()).getOrientation()==LinearLayout.HORIZONTAL)p.width=0;else p.height=0;
        p.weight=1;v.setLayoutParams(p);
    }
    LinearLayout group(LinearLayout parent,boolean row){
        LinearLayout b=new LinearLayout(this);b.setOrientation(row?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        if(row)b.setGravity(Gravity.CENTER_VERTICAL);
        if(parent!=null)parent.addView(b,-1,-2);
        return b;
    }
    LinearLayout row(LinearLayout p){return group(p,true);}
    LinearLayout col(LinearLayout p){return group(p,false);}
    LinearLayout card(LinearLayout parent){
        LinearLayout b=col(parent);b.setBackground(shape(WHITE,18,BORDER));pad(b,15,13);gap(b,10);return b;
    }
    TextView label(LinearLayout p,String value,int size,int color,boolean bold){
        return label(p,new TextView(this),value,size,color,bold);
    }
    TextView label(LinearLayout p,TextView t,String value,int size,int color,boolean bold){
        t.setText(value);t.setTextSize(size);t.setTextColor(color);
        t.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",Typeface.NORMAL));
        t.setIncludeFontPadding(false);t.setGravity(Gravity.CENTER_VERTICAL);pad(t,0,3);
        p.addView(t,p.getOrientation()==LinearLayout.HORIZONTAL?-2:-1,-2);return t;
    }
    TextView hint(LinearLayout p,String value){return label(p,value,14,GREY,false);}
    void heading(LinearLayout p,String name){gap(label(p,name,19,INK,true),17);}
    void action(View v,final String cmd){
        v.setFocusable(true);v.setOnClickListener(new View.OnClickListener(){public void onClick(View v){handle(cmd,v);}});
    }
    TextView btn(LinearLayout p,String text,String cmd,int bg,int color){
        return btn(p,new TextView(this),text,cmd,bg,color);
    }
    TextView btn(LinearLayout p,TextView view,String text,String cmd,int bg,int color){
        TextView b=label(p,view,text,14,color,true);b.setMinHeight(px(47));b.setGravity(Gravity.CENTER);pad(b,9,10);
        b.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x24008775),shape(bg,12,0),shape(WHITE,12,0)));
        if(p.getOrientation()==LinearLayout.VERTICAL)gap(b,10);
        action(b,cmd);b.setAccessibilityDelegate(new View.AccessibilityDelegate(){
            public void onInitializeAccessibilityNodeInfo(View host,android.view.accessibility.AccessibilityNodeInfo info){
                super.onInitializeAccessibilityNodeInfo(host,info);info.setClassName(Button.class.getName());
            }});
        return b;
    }
    TextView button(LinearLayout p,String text,String cmd){return btn(p,text,cmd,TEAL,WHITE);}
    TextView soft(LinearLayout p,String text,String cmd){return btn(p,text,cmd,MINT,DEEP);}
    TextView link(LinearLayout p,String text,String cmd){return btn(p,text,cmd,0,TEAL);}
    // Inset only the background so the visible control is compact but the whole
    // 48 dp row remains tappable. Allow extra height for larger system text.
    TextView compactAction(LinearLayout row,String title,String command,int fill,int color){
        return iconAction(row,title,command,0,fill,color);
    }
    TextView iconAction(LinearLayout row,String title,String command,int image,int fill,int color){
        // Center the icon and text together before measuring the label. Padding
        // changes after layout would invalidate its line breaks on the first draw.
        TextView button=image==0?new TextView(this):new TextView(this){
            @Override protected void onMeasure(int w,int h){
                if(MeasureSpec.getMode(w)==MeasureSpec.EXACTLY){
                    int content=px(21)+Math.round(getPaint().measureText(title));
                    int inset=Math.max(px(5),(MeasureSpec.getSize(w)-content)/2-px(2));
                    if(getPaddingLeft()!=inset)setPadding(inset,px(7),inset,px(7));
                }
                super.onMeasure(w,h);
            }
        };
        TextView view=btn(row,button,title,command,fill,color);
        view.setBackground(new InsetDrawable(view.getBackground(),px(3),px(6),px(3),px(6)));
        view.setMinHeight(px(48));view.setTextSize(13);pad(view,6,9);
        if(image!=0){
            view.setCompoundDrawablePadding(px(5));
            view.setCompoundDrawables(dashboard.icon(image,16,color),null,null,null);
            if(getResources().getConfiguration().screenWidthDp<350)view.setTextSize(12);
        }
        grow(view);
        return view;
    }
    void pairLabel(LinearLayout p,String title,String value,int color){
        LinearLayout r=row(p);gap(r,6);grow(label(r,title,15,INK,false));label(r,value,16,color,true);
    }
    void say(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    void go(String t){
        if(!t.equals("History"))historyAccount="";
        tab=t;limit=50;draw();
    }
    void draw(){
        book=store.book();root.removeAllViews();badge=null;dailyCard=null;
        currency=unit(book);
        if(first&&book!=null){
            first=false;String max="";
            for(JSONObject x:items(book,"rows"))if(s(x,"d").compareTo(max)>0)max=s(x,"d");
            if(!max.isEmpty())month=max.substring(0,7);
        }
        LinearLayout head=row(root);head.setBackgroundColor(BG);pad(head,16,4);
        ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.brand_mark);
        logo.setBackground(shape(TEAL,10,0));head.addView(logo,px(32),px(32));
        TextView title=label(head,"TakaBook Fresh",20,INK,true);
        title.setTypeface(Typeface.DEFAULT_BOLD);title.setLetterSpacing(-.025f);pad(title,8,0);grow(title);
        badge=link(head,store.status,"sync");badge.setTextSize(12);badge.setMinHeight(px(48));pad(badge,2,5);
        dashboard.syncStatus(badge,store.status);
        scroll=new ScrollView(this);scroll.setBackgroundColor(BG);root.addView(scroll,-1,-2);grow(scroll);
        page=col(null);scroll.addView(page,-1,-2);pad(page,16,16);
        if(tab.equals("Home")||tab.equals("History"))page.setPadding(px(16),px(5),px(16),px(16));
        if(book==null||freshWelcome()){
            updates.attach(page,false);
            welcome();
            link(page,"Check for updates","updates");
            return;
        }
        if(freshSetupReady()){
            entryStandards(true);
            return;
        }
        if(tab.equals("Home")||tab.equals("More"))updates.attach(page,tab.equals("Home"));
        if(store.conflict())btn(page,"Review overlapping edits","sync",BLUSH,ROSE);
        if(tab.equals("Budget")){
            LinearLayout r=row(page);
            link(r,"‹","prev").setContentDescription("Previous month");
            TextView monthButton=link(r,format(calendar(month+"-01").getTime(),"MMMM yyyy"),"today");
            grow(monthButton);monthButton.setTextSize(18);monthButton.setTextColor(INK);
            link(r,"›","next").setContentDescription("Next month");
        }
        if(tab.equals("Home"))home();
        else if(tab.equals("History"))history();
        else if(tab.equals("Budget"))budget();
        else more();
        dashboard.navigation(root,tab);
        if(!quick.isEmpty()&&!editing()){String type=quick;quick="";entry(null,type,false,null);}
    }
    private boolean freshSetupReady(){
        JSONObject snapshot=store.state;
        if(book==null||snapshot==null||snapshot.optJSONObject("book")!=book
                ||snapshot.has("base")||snapshot.has("conflict")||book.has("entryStandard"))return false;
        long rev=snapshot.optLong("rev",-2);
        String owner=s(snapshot,"owner");
        // A newly paired device still has revision -1 until the first pull completes.
        boolean local=rev==-1&&owner.isEmpty()&&s(snapshot,"token").isEmpty();
        boolean online=rev==0&&owner.startsWith("u:cf:")&&!s(snapshot,"token").isEmpty();
        return (local||online)&&equal(book,blank())&&!starterNames("bd").isEmpty()&&!starterNames("international").isEmpty();
    }
    boolean freshWelcome(){
        return freshSetupReady()&&!store.paired()&&!getPreferences(MODE_PRIVATE).getBoolean(USED_OFFLINE,false);
    }
    private void entryStandards(boolean initial){
        JSONObject original=book;
        LinearLayout p=initial?page:panel("Entry suggestions");
        if(initial)heading(p,"Set up TakaBook Fresh");
        hint(p,initial?"Choose your accounts, categories and descriptions. All balances start at zero."
            :"Change category and description suggestions. Your accounts, saved items and past entries stay the same. Amounts stay in "+currency.code+".");
        for(String standard:new String[]{"bd","international"}){
            boolean bd=standard.equals("bd");
            boolean current=!initial&&entryStandard(original).equals(standard);
            LinearLayout option=card(p);
            String name=bd?"Bangladesh":"International";
            TextView select=btn(option,name,"",current?TEAL:MINT,current?WHITE:DEEP);
            select.setSelected(current);
            if(initial){
                label(option,bd?"Bangladeshi taka (BDT)":"Choose your currency next",14,DEEP,true);
                label(option,TextUtils.join(" · ",starterNames(standard)),15,INK,true);
            }
            hint(option,bd?"Kacha bazar · Rickshaw fare · Eid bonus":"Rent · Subway fare · Annual bonus");
            select.setOnClickListener(v->{
                if(original!=store.book()||(initial&&!freshSetupReady())){
                    close();draw();say("Your ledger changed. Review it before continuing.");return;
                }
                if(current&&original.has("entryStandard")){close();return;}
                if(initial&&!bd){chooseCurrency(original);return;}
                try{apply(original,withEntryStandard(original,standard,initial));}
                catch(IllegalArgumentException e){say(e.getMessage());}
            });
        }
        if(initial&&!store.paired())link(p,"Sign in with Google","google");
    }
    private void chooseCurrency(JSONObject original){
        LinearLayout p=panel("Choose currency");
        hint(p,"Tap a currency to finish setup. All accounts and reports will use this currency. It cannot be changed later.");
        EditText search=field(p,"Search by name or code","","e.g. Euro or EUR");
        search.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        LinearLayout choices=col(p);
        TextView empty=hint(p,"No matching currency. Try another name or code.");
        empty.setVisibility(View.GONE);
        Map<String,TextView> rows=new LinkedHashMap<>();
        for(Ledger.Unit item:currencyChoices()){
            TextView row=btn(choices,item.code+"  ·  "+item.name,"",BG,DEEP);
            row.setContentDescription(item.code);
            row.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
            row.setMinHeight(px(48));gap(row,5);
            row.setOnClickListener(v->{
                if(store.book()!=original||!freshSetupReady()){
                    close();draw();say("Your ledger changed. Review it before continuing.");return;
                }
                try{apply(original,withEntryStandard(original,"international",true,item.code));}
                catch(IllegalArgumentException e){say(e.getMessage());}
            });
            rows.put((item.code+" "+item.name).toLowerCase(Locale.ROOT),row);
        }
        search.addTextChangedListener(new Watch(){
            public void afterTextChanged(Editable e){
                String query=value(search).toLowerCase(Locale.ROOT);
                int matches=0;
                for(Map.Entry<String,TextView> result:rows.entrySet()){
                    boolean show=result.getKey().contains(query);
                    result.getValue().setVisibility(show?View.VISIBLE:View.GONE);
                    if(show)matches++;
                }
                empty.setVisibility(matches==0?View.VISIBLE:View.GONE);
            }
        });
    }
    void welcome(){
        LinearLayout c=card(page);
        if(store.state==null){heading(c,"Couldn’t open the ledger");hint(c,"Unlock your phone and retry. Your saved file has been kept.");button(c,"Retry","retry");return;}
        label(c,"Welcome to TakaBook Fresh",24,INK,true);
        hint(c,"Sign in to sync with TakaBook on the web. New accounts start with an empty ledger.");
        loginOptions(c);
        soft(c,"Continue offline","offline");
        hint(c,"You can turn on sync later in More → Sync & devices.");
    }
    void googleButton(LinearLayout p){
        ImageButton button=new ImageButton(this);
        button.setImageResource(R.drawable.google_signin);
        button.setScaleType(ImageView.ScaleType.FIT_CENTER);
        button.setContentDescription("Sign in with Google");
        button.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x2200725f),null,shape(WHITE,24,0)));
        pad(button,0,4);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,px(50));
        lp.topMargin=px(12);p.addView(button,lp);
        action(button,"google");
        if(!loginMessage.isEmpty()){
            TextView error=hint(p,loginMessage);error.setTextColor(ROSE);
            error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        }
    }
    void loginOptions(LinearLayout p){
        googleButton(p);
        link(p,"Use a pairing code instead","useCode");
    }
    void beginGoogle(){
        if(login!=null||linking||store.state==null)return;
        if(store.busy){say("Sync is finishing. Try again in a moment.");return;}
        loginMessage="";
        LinearLayout progress=panel("Sign in with Google");
        hint(progress,"Connecting to Google…");
        ProgressBar spinner=new ProgressBar(this);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(px(36),px(36));lp.gravity=Gravity.CENTER;lp.topMargin=px(14);progress.addView(spinner,lp);
        final AlertDialog progressDialog=dialog;
        login=new GoogleLogin(this,new GoogleLogin.Listener(){
            public void onCredential(String idToken){
                if(login==null||isFinishing()||isDestroyed())return;
                login=null;linking=true;
                progressDialog.setOnDismissListener(null);
                ((TextView)progress.getChildAt(0)).setText("Opening your ledger…");
                store.google(idToken,()->{
                    linking=false;
                    if(isDestroyed()||isFinishing())return;
                    progressDialog.dismiss();
                    loginMessage=store.loginError;
                    if(!loginMessage.isEmpty()){loginResult();return;}
                    getPreferences(MODE_PRIVATE).edit().putBoolean(USED_OFFLINE,true).apply();
                    first=true;tab="Home";historyAccount="";
                    if(!editing())draw();
                    say(store.status.equals("Synced")?"Signed in and synced":store.status);
                });
            }
            public void onError(String message){
                login=null;
                progressDialog.setOnDismissListener(null);progressDialog.dismiss();
                loginMessage=message;
                loginResult();
            }
        });
        progressDialog.setOnDismissListener(d->{
            if(login!=null){login.cancel();login=null;}
        });
        login.start();
    }
    void loginResult(){
        if(isFinishing()||isDestroyed())return;
        draw();
        if(book!=null&&!freshWelcome())devices();
    }
    void pairForm(LinearLayout p){
        hint(p,"On your computer, open "+BuildConfig.TAKABOOK_ORIGIN+", sign in with Google and choose Sync & devices → Pair Android. Enter its 16-character code here.");
        EditText code=field(p,"Pairing code","","XXXX XXXX XXXX XXXX");
        code.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        button(p,"Pair this phone","pair").setTag(code);
    }
    void home(){
        long[] v=totals(book,month);
        dashboard.cashFlow(page,month,v);
        dashboard.accounts(page,homeBalances(book,month),list(book,"accounts").length(),maskBalances);
        if(!store.paired()){
            LinearLayout c=card(page);label(c,"Saved on this phone",17,INK,true);
            hint(c,"Sign in with the same Google account you use on the web to sync these entries.");
            googleButton(c);
        }
        if(list(book,"pinned").length()>0){
            heading(page,"Quick add");LinearLayout pins=card(page);
            for(JSONObject x:items(book,"pinned"))soft(pins,display(x)+"   "+currency.money(amount(x)),"pin").setTag(x);
        }
        Map<String,Long> cats=categories(month);
        if(!cats.isEmpty())SpendingRing.show(this,page,cats,v[1]);
        dailyCard=card(page);
        renderDay();
    }
    private void showDay(LocalDate date){
        selectedDay=date.toString().equals(today())?"":date.toString();
        if(dailyCard!=null)renderDay();
    }
    private void jumpToDay(LocalDate date){
        DatePickerDialog picker=new DatePickerDialog(this,(view,y,m,d)->showDay(LocalDate.of(y,m+1,d)),
            date.getYear(),date.getMonthValue()-1,date.getDayOfMonth());
        picker.show();
    }
    private void renderDay(){
        // Redraw just this card. Browsing a day should not move the month selector
        // or send the user back to the top of Home.
        dailyCard.removeAllViews();
        renderedToday=today();
        LocalDate day=LocalDate.parse(selectedDay.isEmpty()?renderedToday:selectedDay);
        boolean current=day.toString().equals(renderedToday);
        if(current)selectedDay="";
        LinearLayout head=row(dailyCard);
        grow(label(head,current?"Today’s entries":"Daily entries",18,INK,true));
        if(current)link(head,"See all","History");
        else link(head,"Today","").setOnClickListener(v->showDay(LocalDate.parse(today())));
        LinearLayout days=row(dailyCard);
        days.setBackground(shape(BG,12,0));
        TextView prev=link(days,"‹","");
        prev.setContentDescription("Previous day");prev.setTextSize(24);prev.setMinWidth(px(48));pad(prev,0,2);
        prev.setEnabled(day.isAfter(LocalDate.of(1900,1,1)));
        prev.setOnClickListener(v->showDay(day.minusDays(1)));
        TextView jump=link(days,day.format(DAY_LABEL),"");
        grow(jump);pad(jump,4,7);jump.setTextSize(14);
        Drawable calendarIcon=getDrawable(R.drawable.tb_calendar).mutate();calendarIcon.setTint(TEAL);
        jump.setCompoundDrawablesWithIntrinsicBounds(calendarIcon,null,null,null);
        jump.setCompoundDrawablePadding(px(4));
        jump.setContentDescription("Jump to date");
        jump.setTooltipText("Jump to date");
        if(Build.VERSION.SDK_INT>=30)jump.setStateDescription(day.format(DAY_LABEL));
        jump.setOnClickListener(v->jumpToDay(day));
        TextView next=link(days,"›","");
        next.setContentDescription("Next day");next.setTextSize(24);next.setMinWidth(px(48));pad(next,0,2);
        next.setEnabled(day.isBefore(LocalDate.of(2100,12,31)));
        next.setOnClickListener(v->showDay(day.plusDays(1)));
        ArrayList<JSONObject> entries=items(book,"rows");
        String date=day.toString();
        entries.removeIf(x->!date.equals(s(x,"d")));
        entries.sort((a,b)->s(b,"time").compareTo(s(a,"time")));
        if(entries.isEmpty())gap(hint(dailyCard,current?"No entries today.":"No entries for this date."),12);
        for(JSONObject x:entries)transaction(dailyCard,x);
    }
    String accountAmount(long value){return maskBalances?"••••••":currency.money(value);}
    void balanceEye(LinearLayout parent){
        ImageButton eye=new ImageButton(this);
        eye.setImageResource(maskBalances?R.drawable.balance_eye_off:R.drawable.balance_eye);
        eye.setContentDescription(maskBalances?"Show account balances":"Hide account balances");
        eye.setScaleType(ImageView.ScaleType.CENTER);
        eye.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x21008775),
            shape(0x99ffffff,24,0),shape(WHITE,24,0)));
        parent.addView(eye,px(48),px(48));
        action(eye,"maskBalances");
    }
    void toggleBalances(){
        final int y=scroll.getScrollY();
        maskBalances=!maskBalances;
        getPreferences(MODE_PRIVATE).edit().putBoolean(MASK_BALANCES,maskBalances).apply();
        draw();
        final ScrollView rebuilt=scroll;
        rebuilt.post(new Runnable(){public void run(){
            rebuilt.scrollTo(0,y);
            rebuilt.announceForAccessibility(maskBalances?"Account balances hidden":"Account balances visible");
        }});
    }
    private void manageHome(){
        LinearLayout controls=panel("Manage accounts");
        hint(controls,homeBalances(book,month).size()+" of "+list(book,"accounts").length()+" accounts shown. Only these accounts count toward your total balance.");
        soft(controls,"Choose accounts","").setOnClickListener(v->{close();new VisibilityDialog().open();});
        if(homeBalances(book,month).size()>1)
            soft(controls,"Rearrange","").setOnClickListener(v->{close();new OrderDialog().open();});
        soft(controls,"Edit accounts","").setOnClickListener(v->{close();go("More");});
    }
    final class VisibilityDialog {
        final JSONObject original=book;
        final ArrayList<JSONObject> accounts=items(original,"accounts");
        final Map<String,Long> amounts=balances(original,month);
        final boolean[] checked=new boolean[accounts.size()];
        final String[] names=new String[accounts.size()];
        TextView preview;
        void open(){
            LinearLayout header=col(null);pad(header,20,12);
            label(header,"Accounts on Home",21,INK,true);
            hint(header,"Only checked accounts appear on Home and count toward its total.");
            preview=label(header,"",17,DEEP,true);gap(preview,6);
            for(int i=0;i<accounts.size();i++){
                JSONObject a=accounts.get(i);String name=s(a,"name");
                checked[i]=onHome(a);names[i]=name+"   "+accountAmount(amounts.get(name));
            }
            dialog=new AlertDialog.Builder(TakaBookActivity.this).setCustomTitle(header)
                .setMultiChoiceItems(names,checked,new DialogInterface.OnMultiChoiceClickListener(){
                    public void onClick(DialogInterface d,int i,boolean value){checked[i]=value;update();}
                }).setNegativeButton("Cancel",null).setPositiveButton("Save",null)
                  .setNeutralButton("Show all",null).create();
            dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            dialog.show();
            dialog.getButton(DialogInterface.BUTTON_NEUTRAL).setOnClickListener(new View.OnClickListener(){
                public void onClick(View v){
                    for(int i=0;i<checked.length;i++){checked[i]=true;dialog.getListView().setItemChecked(i,true);}
                    update();
                }
            });
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).setOnClickListener(new View.OnClickListener(){
                public void onClick(View v){
                    JSONObject next=copy(original);
                    for(int i=0;i<checked.length;i++)showOnHome(list(next,"accounts").optJSONObject(i),checked[i]);
                    apply(original,next);
                }
            });
            update();
        }
        void update(){
            long total=0;boolean changed=false,allVisible=true;
            for(int i=0;i<checked.length;i++){
                JSONObject account=accounts.get(i);
                if(checked[i])total+=amounts.get(s(account,"name"));else allVisible=false;
                if(checked[i]!=onHome(account))changed=true;
            }
            preview.setText("Home total   "+accountAmount(total));preview.setTextColor(!maskBalances&&total<0?ROSE:DEEP);
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).setEnabled(changed);
            dialog.getButton(DialogInterface.BUTTON_NEUTRAL).setEnabled(!allVisible);
        }
    }
    // Reordering only changes a draft list of names until Save order is tapped.
    final class OrderDialog implements View.OnDragListener {
        final JSONObject original=book;
        final ArrayList<String> order=homeNames(original);
        final ScrollView scroller=new ScrollView(TakaBookActivity.this);
        final LinearLayout list=col(null);
        TextView save;
        int dragging=-1;
        void open(){
            LinearLayout frame=col(null);
            pad(frame,18,4);
            hint(frame,"Hold and drag an account, or use the up and down buttons.");
            scroller.addView(list,-1,-2);frame.addView(scroller,-1,-2);
            dialog=new AlertDialog.Builder(TakaBookActivity.this).setTitle("Rearrange accounts")
                .setView(frame).setNegativeButton("Cancel",null).setPositiveButton("Save order",null).create();
            dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            dialog.show();
            save=dialog.getButton(DialogInterface.BUTTON_POSITIVE);
            save.setOnClickListener(new View.OnClickListener(){public void onClick(View view){
                JSONObject next=copy(original);
                reorderHome(next,order);
                apply(original,next);
            }});
            refresh(-1);
        }
        void move(int from,int to){
            if(from==to||from<0||from>=order.size()||to<0||to>=order.size())return;
            String name=order.remove(from);order.add(to,name);
            refresh(to);
            list.announceForAccessibility(name+", position "+(to+1)+" of "+order.size());
        }
        TextView arrow(LinearLayout line,final int i,final int delta){
            boolean up=delta<0,canMove=i+delta>=0&&i+delta<order.size();
            TextView b=link(line,up?"↑":"↓","");
            b.setMinWidth(px(46));b.setMinHeight(px(48));b.setTextSize(21);
            b.setEnabled(canMove);b.setAlpha(canMove?1f:0.23f);
            b.setContentDescription("Move "+order.get(i)+(up?" up":" down"));
            b.setOnClickListener(new View.OnClickListener(){public void onClick(View view){move(i,i+delta);}});
            return b;
        }
        void refresh(final int selected){
            list.removeAllViews();save.setEnabled(!order.equals(homeNames(original)));
            for(int j=0;j<order.size();j++){
                final int i=j;
                final LinearLayout line=row(list);line.setTag(i);gap(line,4);pad(line,5,2);
                line.setBackground(shape(i==selected?MINT:BG,10,0));
                TextView handle=label(line,"≡",22,GREY,false);pad(handle,7,4);
                grow(label(line,order.get(i),15,INK,true));
                line.setOnLongClickListener(new View.OnLongClickListener(){public boolean onLongClick(View view){
                    dragging=i;
                    return view.startDrag(ClipData.newPlainText("Move account",""),new View.DragShadowBuilder(view),OrderDialog.this,0);
                }});
                line.setOnDragListener(this);
                arrow(line,i,-1);arrow(line,i,1);
            }
            if(selected>=0)list.post(new Runnable(){public void run(){
                View v=list.getChildAt(selected);
                if(v!=null)v.requestRectangleOnScreen(new Rect(0,0,v.getWidth(),v.getHeight()),true);
            }});
        }
        public boolean onDrag(View view,DragEvent event){
            if(event.getLocalState()!=this)return false;
            int i=(Integer)view.getTag();
            switch(event.getAction()){
                case DragEvent.ACTION_DRAG_ENTERED:view.setBackground(shape(MINT,10,0));break;
                case DragEvent.ACTION_DRAG_EXITED:case DragEvent.ACTION_DRAG_ENDED:view.setBackground(shape(BG,10,0));break;
                case DragEvent.ACTION_DROP:
                    final int from=dragging,to=i;
                    list.post(new Runnable(){public void run(){move(from,to);}});
                    break;
            }
            return true;
        }
    }
    ArrayList<JSONObject> sorted(){
        ArrayList<JSONObject> a=items(book,"rows");
        Collections.sort(a,new Comparator<JSONObject>(){public int compare(JSONObject a,JSONObject b){
            return (s(b,"d")+s(b,"time")).compareTo(s(a,"d")+s(a,"time"));
        }});return a;
    }
    Map<String,Long> categories(String date){return categories(date,false);}
    Map<String,Long> categories(String date,boolean budgetOnly){
        Map<String,Long> m=new HashMap<>();
        for(JSONObject x:items(book,"rows"))if(s(x,"type").equals("expense")&&s(x,"d").startsWith(date)){
            if(budgetOnly&&x.optBoolean("excludeBudget",false))continue;
            String k=s(x,"cat");m.put(k,(m.containsKey(k)?m.get(k):0L)+amount(x));
        }
        return m;
    }
    List<String> rank(final Map<String,Long> m){
        List<String> names=new ArrayList<>(m.keySet());
        Collections.sort(names,new Comparator<String>(){public int compare(String a,String b){return m.get(b).compareTo(m.get(a));}});
        return names;
    }
    void bar(LinearLayout c,String title,long value,long max,boolean budget){
        int color=budget&&value>max?ROSE:TEAL;
        pairLabel(c,title,currency.money(value)+(budget?" / "+currency.money(max):""),color);
        ProgressBar p=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        p.setProgressTintList(android.content.res.ColorStateList.valueOf(color));p.setMax(1000);
        p.setProgress(max==0?0:(int)Math.min(1000,1000d*value/max));c.addView(p,-1,px(10));
    }
    String display(JSONObject x){
        String sub=s(x,"sub");return sub.isEmpty()?s(x,"cat"):sub;
    }
    void entryContext(LinearLayout c,JSONObject x){
        List<String> details=new ArrayList<>();
        if(!s(x,"payee").isEmpty())details.add(s(x,"payee"));
        if(x.optBoolean("excludeBalance",false))details.add("Outside balance");
        if(x.optBoolean("excludeBudget",false))details.add("Outside budget");
        if(!details.isEmpty()){
            TextView info=hint(c,android.text.TextUtils.join(" · ",details));
            info.setTextSize(12);info.setMaxLines(2);info.setEllipsize(android.text.TextUtils.TruncateAt.END);
        }
    }
    void transaction(LinearLayout c,JSONObject x){
        String type=s(x,"type");boolean out=type.equals("expense"),in=type.equals("income");
        LinearLayout r=row(c);pad(r,0,10);r.setTag(x);action(r,"edit");
        LinearLayout a=col(r);grow(a);
        label(a,display(x),16,INK,true).setMaxLines(2);
        String account=out?s(x,"from"):in?s(x,"to"):s(x,"from")+" → "+s(x,"to");
        hint(a,s(x,"d").substring(5)+" · "+account+(s(x,"sub").isEmpty()?"":" · "+s(x,"cat"))).setTextSize(12);
        entryContext(a,x);
        label(r,(out?"−":in?"+":"")+currency.money(amount(x)),15,out?ROSE:in?TEAL:INK,true);
    }
    void history(){
        LinearLayout tools=card(page);gap(tools,4);pad(tools,11,5);
        LinearLayout dates=row(tools);
        TextView prev=link(dates,"‹","prev"),pick=link(dates,"","chooseMonth"),next=link(dates,"›","next");
        for(TextView edge:new TextView[]{prev,next}){
            edge.setTextSize(22);edge.setMinWidth(px(48));edge.setMinHeight(px(48));pad(edge,0,0);
            edge.setContentDescription(edge==prev?"Previous month":"Next month");
        }
        String date=format(calendar(month+"-01").getTime(),getResources().getConfiguration().screenWidthDp<365?"MMM yyyy":"MMMM yyyy");
        pick.setText(date);pick.setContentDescription("Choose month, "+date);
        pick.setTextColor(INK);pick.setTextSize(16);pick.setMinHeight(px(48));pad(pick,3,3);
        pick.setCompoundDrawables(dashboard.icon(R.drawable.tb_calendar,17,TEAL),null,dashboard.icon(R.drawable.tb_chevron,15,GREY),null);
        pick.setCompoundDrawablePadding(px(6));
        LinearLayout.LayoutParams center=(LinearLayout.LayoutParams)pick.getLayoutParams();
        center.width=0;center.weight=1;pick.setLayoutParams(center);
        if(!historyAccount.isEmpty()){
            if(!choices("name","").contains(historyAccount))historyAccount="";
            else {
                LinearLayout selected=row(tools);
                grow(label(selected,historyAccount,18,INK,true));
                link(selected,"All accounts","clearAccount");
            }
        }
        LinearLayout find=row(tools);gap(find,4);find.setBackground(shape(BG,12,0));
        EditText q=new EditText(this);
        q.setContentDescription("Search transactions");q.setHint("Search transactions");
        q.setTextSize(15);q.setSingleLine(true);q.setHintTextColor(GREY);q.setTextColor(INK);
        q.setText(search);q.setSelection(search.length());q.setMinHeight(px(48));q.setBackground(null);
        q.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        q.setCompoundDrawables(dashboard.icon(R.drawable.tb_search,18,GREY),null,null,null);
        q.setCompoundDrawablePadding(px(8));q.setPadding(px(12),px(6),px(4),px(6));
        find.addView(q,0,-2);grow(q);
        ImageButton clear=new ImageButton(this);clear.setImageResource(R.drawable.tb_x);
        clear.setContentDescription("Clear search");clear.setBackground(new RippleDrawable(
            android.content.res.ColorStateList.valueOf(0x24008775),null,shape(WHITE,20,0)));
        find.addView(clear,px(48),px(48));clear.setVisibility(search.isEmpty()?View.GONE:View.VISIBLE);
        clear.setOnClickListener(v->{q.setText("");q.requestFocus();});
        LinearLayout controls=row(tools);gap(controls,3);
        iconAction(controls,all?"All dates":"This month","range",R.drawable.tb_calendar,MINT,DEEP);
        iconAction(controls,filter.isEmpty()?"All types":cap(filter),"filter",R.drawable.tb_filter,
            filter.isEmpty()?BG:MINT,filter.isEmpty()?INK:DEEP);
        results=col(page);showResults();
        q.addTextChangedListener(new Watch(){public void afterTextChanged(Editable e){
            search=e.toString();clear.setVisibility(e.length()==0?View.GONE:View.VISIBLE);limit=50;showResults();
        }});
    }
    void showResults(){
        results.removeAllViews();int count=0;String query=search.toLowerCase(Locale.ROOT).trim();
        LinearLayout c=card(results);TextView total=hint(c,"");
        for(JSONObject x:sorted()){
            if(!matchesAccount(x,historyAccount))continue;
            if(!all&&!s(x,"d").startsWith(month)||!filter.isEmpty()&&!s(x,"type").equals(filter))continue;
            if(!query.isEmpty()&&!(s(x,"cat")+" "+s(x,"sub")+" "+s(x,"from")+" "+s(x,"to")+" "+s(x,"note")+" "+s(x,"payee")+" "+s(x,"d")+" "+currency.text(amount(x))).toLowerCase(Locale.ROOT).contains(query))continue;
            if(++count<=limit)transaction(c,x);
        }
        total.setText(count==0?"No matching transactions":count+(count==1?" transaction":" transactions"));
        if(count>limit)soft(results,"Show more","load");
    }
    void budget(){
        heading(page,"Monthly limits");button(page,"Set a budget","newBudget");
        Map<String,Long> cats=categories(month,true);int count=0;
        long spent=0;
        for(long value:cats.values())spent+=value;
        for(JSONObject x:items(book,"budgets"))if(month.equals(s(x,"ym"))){
            count++;String cat=s(x,"cat");long used=cat.isEmpty()?spent:cats.containsKey(cat)?cats.get(cat):0;
            LinearLayout c=card(page);c.setTag(x);action(c,"budgetEdit");bar(c,cat.isEmpty()?"Overall":cat,used,amount(x),true);
            hint(c,currency.money(Math.abs(amount(x)-used))+(used>amount(x)?" over limit":" left"));
        }
        if(count==0)hint(page,"Set an overall spending limit or choose a category.");
        heading(page,"Recurring transactions");soft(page,"Add monthly plan","plan");
        for(JSONObject x:items(book,"plans")){
            LinearLayout c=card(page);pairLabel(c,display(x),currency.money(amount(x)),INK);hint(c,"Next due "+s(x,"d"));entryContext(c,x);
            LinearLayout r=row(c);TextView a=soft(r,"Record now","pay"),b=link(r,"Edit","planEdit");a.setTag(x);b.setTag(x);grow(a);grow(b);
        }
    }
    void more(){
        iconAction(row(page),"Categories & descriptions","savedItems",R.drawable.tb_tag,MINT,DEEP);
        iconAction(row(page),"Entry suggestions","entryStandard",R.drawable.tb_tag,WHITE,TEAL);
        LinearLayout accountHeader=row(page);
        gap(accountHeader,12);
        grow(label(accountHeader,"Accounts",20,INK,true));
        balanceEye(accountHeader);
        LinearLayout c=card(page);
        hint(c,"Balances through "+format(calendar(month+"-01").getTime(),"MMM yyyy"));
        Map<String,Long> amounts=balances(book,month);
        for(JSONObject a:items(book,"accounts")){
            String n=s(a,"name");long value=amounts.get(n);
            LinearLayout b=col(c);b.setTag(a);action(b,"accountEdit");pad(b,0,7);
            pairLabel(b,n+(n.equals(s(book,"primary"))?"  •":""),accountAmount(value),!maskBalances&&value<0?ROSE:INK);
            if(!onHome(a))hint(b,"Hidden from Home");
            if(a.has("limit")&&!a.isNull("limit"))hint(b,"Limit "+accountAmount(a.optLong("limit")));
        }
        soft(c,"Add account","account");
        heading(page,"Tools");
        LinearLayout tools=row(page);
        iconAction(tools,"Spending report","report",R.drawable.tb_chart,MINT,DEEP);
        iconAction(tools,"Sync & devices","sync",R.drawable.tb_sync,MINT,DEEP);
        iconAction(row(page),"Save a JSON backup","backup",R.drawable.tb_backup,WHITE,TEAL);
        updates.tools(page);
        hint(page,"TakaBook Fresh  ·  "+list(book,"rows").length()+" transactions  ·  "+currency.code);
    }

    abstract static class Watch implements TextWatcher{
        public void beforeTextChanged(CharSequence s,int start,int count,int after){}
        public void onTextChanged(CharSequence s,int start,int before,int count){}
    }
    LinearLayout panel(String title){return panel(title,null);}
    LinearLayout panel(String title,LinearLayout footer){
        if(editing())dialog.dismiss();
        LinearLayout frame=col(null);frame.setBackgroundColor(WHITE);pad(frame,18,12);
        LinearLayout r=row(frame);grow(label(r,title,21,INK,true));link(r,"Close","close");
        ScrollView sc=new ScrollView(this);frame.addView(sc,-1,-2);
        LinearLayout content=col(null);sc.addView(content,-1,-2);pad(content,1,6);
        if(footer!=null){
            // Give the body the remaining space above the keyboard.
            sc.setLayoutParams(new LinearLayout.LayoutParams(-1,-2,1));
            frame.addView(footer,-1,-2);
        }
        dialog=new AlertDialog.Builder(this).setView(frame).create();
        // AlertDialog checks for editors during creation. Callers add them after panel() returns.
        dialog.create();
        dialog.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();dialog.getWindow().setLayout(-1,-2);
        return content;
    }
    AlertDialog currentPanel(){return dialog;}
    void close(){if(editing())dialog.dismiss();}
    String cap(String s){return s.substring(0,1).toUpperCase(Locale.ROOT)+s.substring(1);}
    void style(LinearLayout p,EditText e,String title,String val,String hint){
        style(p,e,title,val,hint,null);
    }
    void style(LinearLayout p,EditText e,String title,String val,String hint,Runnable add){
        LinearLayout header=add==null?p:row(p);
        TextView caption=label(header,title,14,INK,true);
        if(add==null)gap(caption,10);
        else{
            grow(caption);
            TextView action=link(header,"+ Add","");
            action.setContentDescription("Add "+title.toLowerCase(Locale.ROOT));
            action.setOnClickListener(v->add.run());
        }
        e.setId(View.generateViewId());caption.setLabelFor(e.getId());
        e.setSingleLine(true);e.setTextColor(INK);e.setHintTextColor(GREY);e.setTextSize(17);
        e.setHint(hint);e.setText(val);e.setSelectAllOnFocus(true);e.setMinHeight(px(49));e.setBackground(shape(WHITE,11,BORDER));pad(e,12,9);
        p.addView(e,-1,-2);gap(e,3);
    }
    EditText field(LinearLayout p,String title,String value,String hint){
        EditText e=new EditText(this);style(p,e,title,value,hint);return e;
    }
    String value(EditText e){return e.getText().toString().trim();}
    class Search extends AutoCompleteTextView {
        private final boolean entryPicker;
        private boolean hasChoices;
        private final Runnable openOnFocus=()->{
            if(hasFocus()&&isShown()&&getError()==null&&!isPopupShowing())openChoices();
        };
        Search(LinearLayout p,String title,String val,Collection<String> choices){
            this(p,title,val,choices,null);
        }
        Search(LinearLayout p,String title,String val,Collection<String> choices,Runnable add){
            this(p,title,val,choices,add,0);
        }
        Search(LinearLayout p,String title,String val,Collection<String> choices,Runnable add,int icon){
            super(TakaBookActivity.this);
            entryPicker=icon!=0;
            if(icon==0)style(p,this,title,val,"Search or type…",add);
            else entryField(p,this,title,val,"Search or type…",icon,add);
            setThreshold(1);setDropDownHeight(px(202));
            setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_CAP_SENTENCES|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            options(choices);
            setOnClickListener(v->{selectAll();openChoices();});
        }
        @Override protected void onFocusChanged(boolean focused,int direction,Rect old){
            // super refreshes Description's category-specific adapter via its focus listener.
            super.onFocusChanged(focused,direction,old);
            if(!entryPicker)return;
            // Android can use the whole first tap for focus. Let the keypad collapse
            // and the row move before anchoring suggestions to it.
            removeCallbacks(openOnFocus);
            if(focused)post(openOnFocus);
        }
        private void openChoices(){
            removeCallbacks(openOnFocus);
            if(!hasChoices)return;
            performFiltering("",0);
            showDropDown();
        }
        void options(Collection<String> choices){
            hasChoices=!choices.isEmpty();
            final ArrayList<String> all=new ArrayList<>(choices);
            setAdapter(new ArrayAdapter<String>(TakaBookActivity.this,android.R.layout.simple_dropdown_item_1line,new ArrayList<>(all)){
                final Filter match=new Filter(){
                    protected FilterResults performFiltering(CharSequence input){
                        String q=input==null?"":input.toString().toLowerCase(Locale.ROOT).trim();
                        ArrayList<String> found=new ArrayList<>();
                        for(String v:all)if(v.toLowerCase(Locale.ROOT).contains(q))found.add(v);
                        FilterResults r=new FilterResults();r.values=found;r.count=found.size();return r;
                    }
                    @SuppressWarnings("unchecked") protected void publishResults(CharSequence input,FilterResults r){
                        setNotifyOnChange(false);clear();addAll((List<String>)r.values);notifyDataSetChanged();
                    }
                };
                @Override public Filter getFilter(){return match;}
            });
        }
        @Override public boolean enoughToFilter(){return true;}
    }
    Set<String> choices(String key,String type){
        return choices(key,type,null);
    }
    Set<String> choices(String key,String type,String category){
        if(!key.equals("name"))return entryChoices(book,key,type,category);
        Set<String> values=new LinkedHashSet<>();
        for(JSONObject a:items(book,"accounts"))values.add(s(a,key));
        values.remove("");return values;
    }
    String account(String typed){
        for(String n:choices("name",""))if(n.equalsIgnoreCase(typed))return n;
        return "";
    }
    class Form{
        JSONObject original,old;
        String type;
        EditText amt,note,part;
        Search cat,sub,splitCat,from,to,payee;
        TextView date,time;
        CheckBox pin,split,monthly,includeBalance,includeBudget;
        Map<String,JSONObject> drafts=new HashMap<>();
        boolean plan;
    }
    Form form;
    String existingItem(Collection<String> values,String typed){
        String key=entryKey(typed);
        for(String v:values)if(entryKey(v).equals(key))return entryText(v);
        return "";
    }
    boolean validItem(String name,int limit){
        return !name.isEmpty()&&name.length()<=limit&&name.indexOf('\n')<0&&name.indexOf('\r')<0&&name.indexOf('\0')<0;
    }
    AlertDialog itemPrompt(String title,String action,LinearLayout content,EditText input){
        AlertDialog owner=dialog;
        ScrollView body=new ScrollView(this);body.addView(content,-1,-2);
        AlertDialog child=new AlertDialog.Builder(this).setTitle(title).setView(body)
                .setNegativeButton("Cancel",null).setPositiveButton(action,null).create();
        owner.setOnDismissListener(d->child.dismiss());
        child.setOnDismissListener(d->owner.setOnDismissListener(null));
        Window window=child.getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if(input!=null)window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        child.show();
        if(input!=null&&input.requestFocus())WindowCompat.getInsetsController(window,input).show(WindowInsetsCompat.Type.ime());
        return child;
    }
    void addEntryItem(Form f,Search target){
        boolean description=target==f.sub;
        String title=description?"description":"category";
        int limit=description?150:50;
        String typed=entryText(value(description?f.cat:target));
        String known=existingItem(choices("cat",f.type),typed);
        String parent=known.isEmpty()?typed:known;
        if(description&&!validItem(parent,known.isEmpty()?50:200)){
            f.cat.requestFocus();f.cat.setError("Choose a category or enter a name up to 50 characters.");return;
        }
        LinearLayout content=col(null);pad(content,22,12);
        hint(content,"Save to "+(description?parent+" in ":"")+(f.type.equals("income")?"Income":"Expenses")+" for future entries. No transaction will be added.");
        EditText input=field(content,description?"Description":"Category name",
                description?value(target):known.isEmpty()?typed:"",description?"e.g. Groceries":"e.g. Home supplies");
        target.dismissDropDown();
        AlertDialog add=itemPrompt("Add "+title,"Save "+title,content,input);
        add.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String name=entryText(input.getText().toString());
            if(!validItem(name,limit)){input.setError("Enter a "+title+" of up to "+limit+" characters.");return;}
            if(target==f.splitCat&&entryKey(name).equals(entryKey(value(f.cat)))){
                input.setError("Choose another category.");return;
            }
            String match=existingItem(description?choices("sub",f.type,parent):choices("cat",f.type),name);
            String selected=match.isEmpty()?name:match;
            String cat=description?parent:selected,sub=description?selected:"";
            if(!saveEntryItem(f,cat,sub,input))return;
            Set<String> categories=choices("cat",f.type);
            f.cat.options(categories);
            if(f.splitCat!=null)f.splitCat.options(categories);
            if(description)f.cat.setText(parent,false);
            target.setText(selected,false);target.setSelection(selected.length());
            f.sub.options(choices("sub",f.type,value(f.cat)));
            add.dismiss();
        });
    }
    boolean saveEntryItem(Form f,String cat,String sub,EditText input){
        JSONObject next;
        try{next=addSavedItem(f.original,f.type,cat,sub);}
        catch(IllegalArgumentException e){input.setError(e.getMessage());return false;}
        return saveEntryData(f,next,input);
    }
    boolean saveEntryData(Form f,JSONObject next,EditText input){
        if(next==f.original)return true;
        try{store.change(f.original,next);}
        catch(IllegalStateException e){input.setError("The ledger changed. Reopen this entry before saving.");return false;}
        catch(Exception e){input.setError("Couldn’t save. Check available storage and the ledger size.");return false;}
        // Keep the transaction draft open on the new snapshot for its eventual save.
        f.original=book=next;
        if(store.paired())sync(null,0);
        return true;
    }
    final class SavedItemsDialog {
        String type="expense",category="",categoryQuery="";
        JSONObject original=book;
        Map<String,LinkedHashSet<String>> catalog;
        LinearLayout rows;
        EditText search;
        int shown;

        void open(){
            catalog=entryCatalog(original,type);
            showList("");
        }
        String count(int n){return n+(n==1?" description":" descriptions");}
        void showList(String initial){
            boolean top=category.isEmpty();
            LinearLayout p=panel(top?"Categories & descriptions":"Descriptions");
            if(top){
                LinearLayout tabs=row(p);
                int width=getResources().getConfiguration().screenWidthDp;
                if(width>=330&&getResources().getConfiguration().fontScale<=1.2f){
                    LinearLayout.LayoutParams size=(LinearLayout.LayoutParams)tabs.getLayoutParams();
                    size.width=px(236);size.gravity=Gravity.CENTER_HORIZONTAL;tabs.setLayoutParams(size);
                }
                for(String kind:new String[]{"expense","income"}){
                    boolean selected=kind.equals(type);
                    TextView tab=compactAction(tabs,cap(kind),"",selected?TEAL:BG,selected?WHITE:GREY);
                    tab.setSelected(selected);
                    tab.setOnClickListener(v->{if(!selected){type=kind;open();}});
                }
                gap(hint(p,"Tap a category to manage descriptions. Changes affect suggestions only. Past transactions and reports stay unchanged."),4);
            }else{
                link(p,"‹  All "+type+" categories","").setOnClickListener(v->allCategories());
                label(p,category,18,DEEP,true);
                dialog.setOnCancelListener(d->{if(!isFinishing()&&!isDestroyed())allCategories();});
            }
            search=field(p,"Search",initial,top?"Category or description":"Search descriptions");
            search.setSelectAllOnFocus(false);
            search.setSelection(initial.length());
            rows=col(p);gap(rows,8);
            search.addTextChangedListener(new Watch(){
                public void afterTextChanged(Editable e){shown=30;renderRows();}
            });
            shown=30;renderRows();
        }
        void allCategories(){category="";showList(categoryQuery);}
        void renderRows(){
            rows.removeAllViews();
            boolean top=category.isEmpty();
            String q=entryKey(value(search));
            Collection<String> source=top?catalog.keySet():catalog.get(category);
            ArrayList<String> names=new ArrayList<>();
            for(String name:source){
                if(entryKey(name).contains(q))names.add(name);
                else if(top)for(String child:catalog.get(name))if(entryKey(child).contains(q)){names.add(name);break;}
            }
            names.sort(String.CASE_INSENSITIVE_ORDER);
            if(names.isEmpty()){
                hint(rows,q.isEmpty()?"Use + Add in a transaction to save a suggestion.":"No matching suggestions.");
                return;
            }
            for(int i=0;i<Math.min(names.size(),shown);i++){
                String name=names.get(i),kind=top?"category":"description";
                String cat=top?name:category,sub=top?"":name;
                LinearLayout r=row(rows);pad(r,0,4);
                LinearLayout title=col(r);grow(title);
                label(title,name,16,INK,true);
                if(top){
                    int n=catalog.get(name).size();
                    hint(title,count(n)+"  ›");
                    title.setContentDescription("View descriptions for "+name+", "+count(n));
                    title.setFocusable(true);title.setMinimumHeight(px(48));
                    title.setOnClickListener(v->{
                        categoryQuery=value(search);category=name;
                        showList(entryKey(name).contains(q)?"":categoryQuery);
                    });
                }
                TextView edit=link(r,"Edit",""),remove=btn(r,"Delete","",0,ROSE);
                edit.setContentDescription("Edit "+kind+" "+name);
                remove.setContentDescription("Delete "+kind+" "+name);
                edit.setOnClickListener(v->prompt(cat,sub,false));
                remove.setOnClickListener(v->prompt(cat,sub,true));
                View rule=new View(TakaBookActivity.this);rule.setBackgroundColor(BORDER);rows.addView(rule,-1,px(1));
            }
            if(names.size()>shown)soft(rows,"Show more","").setOnClickListener(v->{shown+=30;renderRows();});
        }
        void prompt(String cat,String sub,boolean delete){
            boolean top=sub.isEmpty();
            String kind=top?"category":"description",name=top?cat:sub;
            LinearLayout content=col(null);pad(content,20,12);
            int n=catalog.get(cat).size();
            if(delete){
                String what=top?"“"+cat+"”"+(n==0?"":" and its "+count(n)):"“"+sub+"” from “"+cat+"”";
                label(content,"Remove "+what+" from "+type+" suggestions on your synced devices?",16,INK,false);
            }else if(top)hint(content,n==0?"This changes the name in "+type+" suggestions.":"The new category name will apply to "+count(n)+".");
            else hint(content,cap(type)+"  ·  "+cat);
            hint(content,"Past transactions and reports stay unchanged.");
            EditText input=delete?null:field(content,top?"Category name":"Description",name,"");
            AlertDialog prompt=itemPrompt((delete?"Delete ":"Edit ")+kind,delete?"Delete":"Save",content,input);
            Button confirm=prompt.getButton(AlertDialog.BUTTON_POSITIVE);
            if(delete)confirm.setTextColor(ROSE);
            confirm.setOnClickListener(v->{
                String replacement=delete?null:entryText(value(input));
                if(!delete&&!validItem(replacement,top?50:150)){
                    input.setError("Enter a "+kind+" of up to "+(top?50:150)+" characters.");return;
                }
                JSONObject next;
                try{next=changeEntryItem(original,type,cat,sub,replacement);}
                catch(IllegalArgumentException e){
                    if(input==null)say(e.getMessage());else input.setError(e.getMessage());
                    return;
                }
                if(next==original){prompt.dismiss();return;}
                try{store.change(original,next);}
                catch(IllegalStateException e){
                    prompt.dismiss();close();draw();say("The ledger changed. Reopen Categories & descriptions and try again.");return;
                }
                catch(Exception e){say("Couldn’t save. Check available storage and the ledger size.");return;}
                original=book=next;prompt.dismiss();
                catalog=entryCatalog(original,type);
                if(!catalog.containsKey(category))category="";
                showList(delete?value(search):"");
                if(store.paired())sync(null,0);
                say(cap(kind)+(delete?" deleted":" updated"));
            });
        }
    }
    // Keep each label visible after typing and leave the full line available to
    // long category and account names, including in narrow split-screen windows.
    void entryField(LinearLayout p,EditText field,String title,String val,String placeholder,int icon,Runnable add){
        LinearLayout line=row(p);gap(line,6);line.setId(View.generateViewId());
        line.setBackground(shape(WHITE,12,BORDER));line.setMinimumHeight(px(54));pad(line,5,2);
        ImageView glyph=new ImageView(this);glyph.setImageDrawable(dashboard.icon(icon,19,TEAL));
        glyph.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        line.addView(glyph,px(35),px(36));
        LinearLayout body=col(line);grow(body);pad(body,4,2);
        TextView caption=label(body,title,12,GREY,true);pad(caption,0,0);
        field.setId(View.generateViewId());caption.setLabelFor(field.getId());
        field.setSingleLine(true);field.setTextColor(INK);field.setHintTextColor(GREY);
        field.setHint(placeholder);field.setTextSize(16);field.setText(val);field.setSelectAllOnFocus(true);
        field.setBackground(null);pad(field,0,0);field.setMinHeight(px(24));body.addView(field,-1,-2);
        if(field instanceof Search)((Search)field).setDropDownAnchor(line.getId());
        line.setOnClickListener(v->{
            field.requestFocus();
            WindowCompat.getInsetsController(dialog.getWindow(),field).show(WindowInsetsCompat.Type.ime());
            if(field instanceof Search)field.performClick();
        });
        if(add!=null){
            ImageButton plus=new ImageButton(this);plus.setImageDrawable(dashboard.icon(R.drawable.tb_plus,18,TEAL));
            String action="Add "+title.toLowerCase(Locale.ROOT);
            plus.setTooltipText(action);plus.setContentDescription(action);
            plus.setBackground(new InsetDrawable(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x24008775),
                    shape(MINT,10,0),shape(WHITE,10,0)),px(8)));
            plus.setOnClickListener(v->add.run());line.addView(plus,px(48),px(48));
        }
    }
    CheckBox entryOption(LinearLayout p,String title,boolean checked){
        CheckBox option=new CheckBox(this);option.setText(title);option.setTextSize(14);option.setTextColor(INK);
        option.setChecked(checked);option.setMinHeight(px(44));p.addView(option,-1,-2);return option;
    }
    void addEntryAccount(Form f,Search target){
        LinearLayout content=col(null);pad(content,22,12);
        String typed=value(target);
        EditText name=field(content,"Name",account(typed).isEmpty()?typed:"","Account name");
        EditText opening=field(content,currencyLabel("Opening balance"),"0",currency.placeholder);
        opening.setRawInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_FLAG_DECIMAL|InputType.TYPE_NUMBER_FLAG_SIGNED);
        hint(content,"Saves this account now. Manage its settings in More.");
        target.dismissDropDown();
        AlertDialog add=itemPrompt("Add account","Save account",content,name);
        add.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String n=entryText(value(name));
            if(!validItem(n,200)||!account(n).isEmpty()){
                name.setError("Enter a unique account name up to 200 characters.");return;
            }
            long balance;
            try{balance=currency.calc(value(opening));}
            catch(IllegalArgumentException|ArithmeticException e){opening.requestFocus();opening.setError("Check the opening balance.");return;}
            JSONObject next=copy(f.original);
            list(next,"accounts").put(obj("name",n,"opening",balance,"loan",false));
            if(!saveEntryData(f,next,name))return;
            Set<String> accounts=choices("name","");
            if(f.from!=null)f.from.options(accounts);
            if(f.to!=null)f.to.options(accounts);
            target.setText(n,false);target.setSelection(n.length());add.dismiss();
        });
    }
    void entry(JSONObject old,String type,boolean plan,JSONObject preset){
        final Form f=new Form();form=f;f.original=book;f.old=old;f.type=type;f.plan=plan;
        JSONObject data=old!=null?old:preset;
        boolean expense=type.equals("expense"),transfer=type.equals("transfer");
        boolean sticky=getResources().getConfiguration().screenHeightDp>=480;
        LinearLayout actions=row(null);
        LinearLayout p=panel((old==null?"Add ":"Edit ")+(plan?"monthly plan":"transaction"),sticky?actions:null);
        if(old==null){
            LinearLayout tabs=row(p);tabs.setBackground(shape(BG,13,0));
            for(String k:new String[]{"expense","income","transfer"}){
                boolean selected=type.equals(k);
                TextView b=compactAction(tabs,cap(k),"switch",selected?TEAL:BG,selected?WHITE:GREY);
                b.setTag(k);b.setSelected(selected);pad(b,2,9);
            }
        }
        EntryControls.add(this,p,f,data==null?"":currency.text(amount(data)),
                old==null?today():s(old,"d"),old==null?format(new Date(),"HH:mm"):s(old,"time"));
        if(!transfer){
            Set<String> categories=choices("cat",type);
            String category=data==null?existingItem(categories,expense?"Food":"Salary"):s(data,"cat");
            if(data==null&&category.isEmpty()&&!categories.isEmpty())category=categories.iterator().next();
            f.cat=new Search(p,"Category",category,categories,()->addEntryItem(f,f.cat),R.drawable.tb_tag);
        }
        String primary=s(book,"primary");Set<String> accounts=choices("name","");
        String other="";for(String a:accounts)if(!a.equals(primary)){other=a;break;}
        if(expense||transfer)f.from=new Search(p,transfer?"From account":"Account",data==null?primary:s(data,"from"),
                accounts,()->addEntryAccount(f,f.from),R.drawable.tb_wallet);
        if(!expense)f.to=new Search(p,transfer?"To account":"Account",data==null?(transfer?other:primary):s(data,"to"),
                accounts,()->addEntryAccount(f,f.to),R.drawable.tb_wallet);
        f.sub=new Search(p,"Description",s(data,"sub"),choices("sub",type,transfer?null:value(f.cat)),
                transfer?null:()->addEntryItem(f,f.sub),R.drawable.tb_search);
        if(!transfer){
            f.sub.setOnFocusChangeListener((view,focused)->{
                if(focused)f.sub.options(choices("sub",type,value(f.cat)));
            });
            Set<String> payees=new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for(JSONObject x:items(book,"rows"))if(type.equals(s(x,"type"))&&!s(x,"payee").isEmpty())payees.add(s(x,"payee"));
            f.payee=new Search(p,expense?"Payee":"Received from",s(data,"payee"),payees,null,R.drawable.tb_bank);
            f.payee.setHint("Optional");
        }
        f.note=new EditText(this);entryField(p,f.note,"Note",s(data,"note"),"Optional",R.drawable.tb_history,null);
        if(expense&&!plan&&old==null){
            f.split=entryOption(p,"Split between two categories",false);
            final LinearLayout b=col(p);b.setVisibility(View.GONE);
            f.splitCat=new Search(b,"Second category","",choices("cat",type),()->addEntryItem(f,f.splitCat),R.drawable.tb_tag);
            EntryControls.addSplitAmount(this,b,f);
            f.split.setOnCheckedChangeListener((cb,yes)->{
                b.setVisibility(yes?View.VISIBLE:View.GONE);
                // A quick-add preset represents one category, never half a split.
                f.pin.setVisibility(yes?View.GONE:View.VISIBLE);
            });
        }
        if(expense&&!plan)f.pin=entryOption(p,"Pin to quick add",false);
        if(!plan&&old==null){
            f.monthly=entryOption(p,"Remind me monthly",false);
            TextView info=hint(p,"Record this entry now and add a plan in Budget for next month. Future entries need your confirmation.");
            info.setVisibility(View.GONE);
            f.monthly.setOnCheckedChangeListener((cb,yes)->info.setVisibility(yes?View.VISIBLE:View.GONE));
        }
        LinearLayout status=col(p);gap(status,5);pad(status,5,0);status.setBackground(shape(BG,12,0));
        f.includeBalance=entryOption(status,transfer?"Include in both account balances":"Include in account balance",
                data==null||!data.optBoolean("excludeBalance"));
        if(expense)f.includeBudget=entryOption(status,"Include in budget",data==null||!data.optBoolean("excludeBudget"));
        if(old!=null)compactAction(actions,"Delete","delete",BLUSH,ROSE);
        if(old==null&&!plan)compactAction(actions,"Save & add another","again",MINT,DEEP);
        compactAction(actions,plan?"Save plan":"Save "+type,"save",TEAL,WHITE);
        if(!sticky)p.addView(actions,-1,-2);
        Window window=dialog.getWindow();
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN);
        f.amt.requestFocus();
    }
    boolean apply(JSONObject original,JSONObject next){
        try{store.change(original,next);}
        catch(IllegalStateException e){say("The ledger changed. Reopen this entry before saving.");return false;}
        catch(Exception e){say("Couldn’t save. Check available storage and the ledger size.");return false;}
        close();draw();if(store.paired())sync(null,0);else say("Saved on this phone");return true;
    }
    void switchEntryType(String type){
        Form src=form;
        if(type.equals(src.type))return;
        // Only hold data, never a reference to a dismissed dialog. A switch
        // back to Expense can then restore an unfinished split without applying
        // its payee, budget or pin settings to another transaction type.
        JSONObject draft=obj();
        if(src.cat!=null){set(draft,"cat",value(src.cat));set(draft,"payee",value(src.payee));}
        if(src.from!=null)set(draft,"from",value(src.from));
        if(src.to!=null)set(draft,"to",value(src.to));
        if(src.includeBudget!=null)set(draft,"budget",src.includeBudget.isChecked());
        if(src.pin!=null)set(draft,"pin",src.pin.isChecked());
        if(src.split!=null){
            set(draft,"split",src.split.isChecked());set(draft,"second",value(src.splitCat));set(draft,"part",value(src.part));
        }
        src.drafts.put(src.type,draft);
        entry(null,type,src.plan,null);
        Form dest=form;dest.drafts=src.drafts;
        dest.amt.setText(src.amt.getText().toString());dest.amt.setSelection(dest.amt.length());
        dest.note.setText(src.note.getText().toString());dest.sub.setText(src.sub.getText().toString(),false);
        dest.date.setText(src.date.getText());dest.time.setText(src.time.getText());
        dest.includeBalance.setChecked(src.includeBalance.isChecked());
        if(dest.monthly!=null)dest.monthly.setChecked(src.monthly.isChecked());
        JSONObject restored=dest.drafts.get(type);
        if(restored==null)return;
        if(dest.cat!=null){dest.cat.setText(s(restored,"cat"),false);dest.payee.setText(s(restored,"payee"),false);}
        if(dest.from!=null)dest.from.setText(s(restored,"from"),false);
        if(dest.to!=null)dest.to.setText(s(restored,"to"),false);
        if(dest.includeBudget!=null)dest.includeBudget.setChecked(restored.optBoolean("budget",true));
        if(dest.pin!=null)dest.pin.setChecked(restored.optBoolean("pin"));
        if(dest.split!=null){
            dest.split.setChecked(restored.optBoolean("split"));
            dest.splitCat.setText(s(restored,"second"),false);dest.part.setText(s(restored,"part"));
        }
    }
    void entryError(EditText field,String message){
        field.requestFocus();field.setError(message);
        if(field instanceof Search)((Search)field).dismissDropDown();
    }
    long entryAmount(EditText field){
        try{
            long n=currency.calc(value(field));
            if(n>0)return n;
        }catch(ArithmeticException|IllegalArgumentException ignored){}
        entryError(field,"Enter a positive amount or a complete calculation.");return 0;
    }
    void appendReminder(JSONObject b,JSONObject row){
        String date=s(row,"d");int day=Integer.parseInt(date.substring(8));
        JSONObject plan=copy(row);
        set(plan,"id",uid());set(plan,"day",day);set(plan,"d",step(date.substring(0,7),1,day));
        list(b,"plans").put(plan);
    }
    void saveEntry(boolean again){
        Form f=form;
        long n=entryAmount(f.amt);if(n==0)return;
        String cat=f.cat==null?"Transfer":value(f.cat);
        if(!validItem(cat,200)){entryError(f.cat,"Enter a category up to 200 characters.");return;}
        String from=f.from==null?"":account(value(f.from)),to=f.to==null?"":account(value(f.to));
        if(f.from!=null&&from.isEmpty()){entryError(f.from,"Choose an account or add one.");return;}
        if(f.to!=null&&to.isEmpty()){entryError(f.to,"Choose an account or add one.");return;}
        if(from.equals(to)){entryError(f.to,"Choose two different accounts for a transfer.");return;}
        String date=f.date.getText().toString(),time=f.time.getText().toString(),sub=value(f.sub);
        String payee=f.payee==null?"":entryText(value(f.payee));
        if(!payee.isEmpty()&&!validItem(payee,100)){entryError(f.payee,"Use one line of up to 100 characters.");return;}
        boolean monthly=f.monthly!=null&&f.monthly.isChecked();
        if(monthly&&date.startsWith("9999-12")){say("Choose an earlier date for a monthly plan.");return;}
        JSONObject x=obj("id",f.old==null?uid():s(f.old,"id"),"d",date,"time",time,
            "type",f.type,"cat",cat,"sub",sub,"from",from,"to",to,"cents",n,"note",value(f.note),"source",s(f.old,"source"));
        if(!payee.isEmpty())set(x,"payee",payee);
        if(!f.includeBalance.isChecked())set(x,"excludeBalance",true);
        if(f.includeBudget!=null&&!f.includeBudget.isChecked())set(x,"excludeBudget",true);
        if(f.plan){
            // Retain e.g. the 31st for a reminder whose February due date was clamped.
            int day=Integer.parseInt(date.substring(8));
            if(f.old!=null&&date.equals(s(f.old,"d")))day=f.old.optInt("day",day);
            set(x,"day",day);
        }
        JSONObject second=null;
        if(f.split!=null&&f.split.isChecked()){
            String category=value(f.splitCat);
            if(!validItem(category,200)||entryKey(category).equals(entryKey(cat))){
                entryError(f.splitCat,"Choose another category up to 200 characters.");return;
            }
            long part=entryAmount(f.part);if(part==0)return;
            if(part>=n){entryError(f.part,"Enter less than the total amount.");return;}
            second=copy(x);set(second,"cat",category);set(second,"id",uid());set(second,"cents",part);set(x,"cents",n-part);
        }
        // One snapshot and one store change keep the split and its plans atomic.
        JSONObject b=copy(f.original);
        replace(b,f.plan?"plans":"rows",x,false);
        if(second!=null)list(b,"rows").put(second);
        if(monthly){
            if(list(b,"plans")==null)set(b,"plans",new JSONArray());
            appendReminder(b,x);if(second!=null)appendReminder(b,second);
        }
        if(second==null&&f.pin!=null&&f.pin.isChecked()){
            JSONObject pin=obj("cat",cat,"sub",sub,"from",from,"cents",amount(x));
            for(String key:new String[]{"payee","excludeBalance","excludeBudget"})if(x.has(key))set(pin,key,x.opt(key));
            list(b,"pinned").put(pin);
        }
        String previousMonth=month;
        if(!f.plan)month=date.substring(0,7);
        if(!apply(f.original,b)){month=previousMonth;return;}
        if(again){
            entry(null,f.type,false,null);
            form.date.setText(date);
            if(form.cat!=null)form.cat.setText(cat,false);
            if(form.from!=null)form.from.setText(from,false);
            if(form.to!=null)form.to.setText(to,false);
        }
    }
    void confirmDelete(final JSONObject original,final JSONObject x,final String key){
        new AlertDialog.Builder(this).setTitle("Delete this entry?").setMessage("It will also be removed from paired devices.")
            .setNegativeButton("Cancel",null).setPositiveButton("Delete",new DialogInterface.OnClickListener(){
                public void onClick(DialogInterface d,int i){
                    JSONObject b=copy(original);replace(b,key,x,true);
                    if(key.equals("rows"))list(b,"deleted").put(s(x,"id"));apply(original,b);
                }}).show();
    }
    void accountForm(final JSONObject a){
        final JSONObject original=book;
        LinearLayout p=panel(a==null?"Add account":"Edit account");
        final EditText n=field(p,"Name",s(a,"name"),"Account name");n.setEnabled(a==null);
        final EditText value=field(p,currencyLabel("Opening balance"),a==null?"0":currency.text(a.optLong("opening")),currency.placeholder);
        final CheckBox primary=new CheckBox(this);primary.setText("Use as default");primary.setChecked(s(a,"name").equals(s(book,"primary")));p.addView(primary);
        final CheckBox visible=new CheckBox(this);visible.setText("Show on Home and include in total");
        visible.setChecked(a==null||onHome(a));p.addView(visible);
        final CheckBox loan=new CheckBox(this);loan.setText("Loan or credit account");loan.setChecked(a!=null&&a.optBoolean("loan",s(a,"name").toLowerCase(Locale.ROOT).contains("loan")));p.addView(loan);
        final EditText limit=field(p,currencyLabel("Credit limit"),a==null||a.isNull("limit")?"":currency.text(a.optLong("limit")),"Optional");
        button(p,"Save account","").setOnClickListener(new View.OnClickListener(){public void onClick(View v){
            String name=value(n);
            if(name.isEmpty()||name.length()>200||a==null&&!account(name).isEmpty()){say("Choose a unique account name.");return;}
            try{
                JSONObject next=copy(original),item=obj("name",name,"opening",currency.calc(value(value)),"loan",loan.isChecked());
                if(!value(limit).isEmpty()){long max=currency.calc(value(limit));if(max<=0)throw new IllegalArgumentException();set(item,"limit",max);}
                showOnHome(item,visible.isChecked());
                if(primary.isChecked())set(next,"primary",name);
                replace(next,"accounts",item,false);apply(original,next);
            }catch(Exception e){say("Check the opening balance and credit limit.");}
        }});
    }
    void budgetForm(final JSONObject x){
        final JSONObject original=book;LinearLayout p=panel("Budget · "+month);
        final Search category=new Search(p,"Category",s(x,"cat"),choices("cat","expense"));category.setHint("Leave blank for all spending");category.setEnabled(x==null);
        final EditText n=field(p,"Monthly limit ("+currency.symbol+")",x==null?"":currency.text(amount(x)),currency.placeholder);
        button(p,"Save budget","").setOnClickListener(new View.OnClickListener(){public void onClick(View v){
            try{
                long max=currency.calc(value(n));if(max<=0)throw new IllegalArgumentException();
                JSONObject b=copy(original);replace(b,"budgets",obj("ym",month,"cat",value(category),"cents",max),false);apply(original,b);
            }catch(Exception e){say("Enter a positive budget.");}
        }});
        if(x!=null)btn(p,"Delete budget","",BLUSH,ROSE).setOnClickListener(new View.OnClickListener(){public void onClick(View v){confirmDelete(original,x,"budgets");}});
    }
    void devices(){
        if(book==null||freshWelcome()){if(store.state==null){if(!store.busy)sync(null,0);}else beginGoogle();return;}
        LinearLayout p=panel("Sync & devices");
        label(p,store.status,19,TEAL,true);
        long t=Math.max(store.checked,store.state.optLong("at"));
        if(t>0)hint(p,"Last checked "+format(new Date(t),"d MMM yyyy, HH:mm"));
        if(store.conflict()){
            if(store.state.has("onlineCurrency")){
                String online=s(store.state,"onlineCurrency");
                hint(p,"This phone uses "+currency.code+" and your online ledger uses "+online+". These amounts cannot be combined. Save a phone backup first. Keeping the online ledger replaces this phone’s data.");
                soft(p,"Save phone backup","backup");
                button(p,"Keep online changes","theirs");
                return;
            }
            hint(p,"The same data changed on your phone and online. Choose a version for all conflicts in "+s(store.state,"conflict")+". Save a backup first if needed.");
            soft(p,"Save phone backup","backup");button(p,"Keep online changes","theirs");soft(p,"Keep phone changes","mine");
        }else if(!store.paired()||store.needsLogin||store.status.startsWith("Check pairing")||store.status.equals("Different ledger")){
            if(store.pending())hint(p,"Offline edits will merge into your ledger. Choose the same Google account you use on the web.");
            else hint(p,"Sign in with the Google account you use on the web to sync automatically.");
            loginOptions(p);
        }else{
            hint(p,"Your changes sync after saving, when you reopen the app and periodically while connected.");
            button(p,"Sync now","retry");
            hint(p,"To reconnect with Google, choose the account for this ledger.");
            googleButton(p);
            soft(p,"Disconnect phone","unlink");
            hint(p,"Disconnecting stops sync. Your local copy stays on this phone.");
        }
    }
    private void reportTotals(LinearLayout parent,long[] totals){
        long net=totals[0]-totals[1];
        pairLabel(parent,"Net cash flow",currency.money(net),net<0?ROSE:DEEP);
        // Keep long amounts intact at large system font sizes.
        HorizontalScrollView scroll=new HorizontalScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackground(shape(BG,12,0));
        parent.addView(scroll,-1,-2);gap(scroll,7);
        LinearLayout columns=row(null);scroll.addView(columns,-2,-2);
        pad(columns,2,6);
        String[] labels={"Income","Expenses","Transfers"};
        int[] colors={TEAL,ROSE,INK};
        for(int i=0;i<labels.length;i++){
            LinearLayout column=col(null);
            columns.addView(column,new LinearLayout.LayoutParams(-2,-2,1));
            pad(column,6,0);
            int align=i==0?Gravity.START:i==1?Gravity.CENTER_HORIZONTAL:Gravity.END;
            label(column,labels[i],12,GREY,false).setGravity(align);
            label(column,currency.money(totals[i]),15,colors[i],true).setGravity(align);
        }
    }
    private String currencyLabel(String label){
        return currency.code.equals("BDT")?label:label+" ("+currency.code+")";
    }
    void report(boolean year){
        String period=year?month.substring(0,4):month;
        LinearLayout p=panel("Report · "+period);
        long[] t=totals(book,period);
        reportTotals(p,t);
        LinearLayout actions=row(p);gap(actions,6);
        iconAction(actions,"Share report","shareReport",R.drawable.tb_share,TEAL,WHITE).setTag(period);
        iconAction(actions,year?"Month report":"Full year",year?"report":"year",R.drawable.tb_calendar,MINT,DEEP);
        gap(label(p,"Expenses by category",17,INK,true),12);
        SpendingRing.showReport(this,p,categories(period),t[1]);
        LinearLayout total=row(p);gap(total,9);pad(total,10,6);
        total.setBackground(shape(BG,10,0));
        String value=currency.money(t[1]);
        TextView caption=label(total,"Total expenses",15,INK,true);
        TextView amount=label(total,value,16,INK,true);
        if(caption.getPaint().measureText("Total expenses")+amount.getPaint().measureText(value)
                >px(getResources().getConfiguration().screenWidthDp-104)){
            total.setOrientation(LinearLayout.VERTICAL);
        }else grow(caption);
    }
    boolean reportCurrent(String period){
        if(book==store.book()&&month.startsWith(period))return true;
        close();draw();say("Your data changed. Reopen the report to share the latest totals.");
        return false;
    }
    void previewReport(String period,boolean detailed){
        if(!reportCurrent(period))return;
        ReportShare report=new ReportShare(book,period,detailed);
        LinearLayout p=panel("Share report");
        TextView summary=label(p,report.summary,16,INK,false);
        summary.setBackground(shape(BG,12,BORDER));pad(summary,14,12);summary.setLineSpacing(px(4),1);
        boolean inline=getResources().getConfiguration().screenWidthDp/getResources().getConfiguration().fontScale>=374;
        LinearLayout formats=row(p);gap(formats,8);
        if(inline)grow(label(formats,"PDF format",14,INK,true));
        else{
            // Stack the caption on small screens so the two labels have room to wrap.
            formats.setOrientation(LinearLayout.VERTICAL);
            label(formats,"PDF format",14,INK,true);
            formats=row(formats);
        }
        for(boolean detail:new boolean[]{false,true}){
            boolean selected=detail==detailed;
            TextView tab=compactAction(formats,detail?"Detailed":"Summary","",selected?TEAL:BG,selected?WHITE:GREY);
            tab.setSelected(selected);
            tab.setOnClickListener(v->{if(!selected)previewReport(period,detail);});
        }
        String scope=detailed?(report.annual?"Monthly":"Daily")+" totals, income and expenses by category, and "
            +report.entries.size()+(report.entries.size()==1?" transaction":" transactions")
            +" with dates, types, descriptions and amounts. Review descriptions before sharing."
            :"Totals and expense categories"+(report.annual?", plus monthly cash flow":"")+". No individual transactions.";
        gap(hint(p,scope+" Account names and notes stay private."),3);
        LinearLayout share=row(p);gap(share,7);
        iconAction(share,"Share PDF","sharePdf",R.drawable.tb_share,TEAL,WHITE).setTag(report);
        compactAction(share,"Share text","shareText",MINT,DEEP).setTag(report);
        hint(p,"Text includes only the totals above.");
        link(p,"Back to report",report.annual?"year":"report");
    }
    void chooseReportApp(Intent send){
        try{startActivity(Intent.createChooser(send,"Share report"));}
        catch(ActivityNotFoundException|SecurityException e){say("No app could share this report.");}
    }
    void shareReportPdf(ReportShare report,TextView button){
        if(!reportCurrent(report.period))return;
        AlertDialog preview=dialog;
        button.setEnabled(false);button.setText("Preparing PDF…");
        new Thread(()->{
            Intent send;
            try{send=report.pdfIntent(getApplicationContext());}
            catch(Exception e){send=null;}
            final Intent result=send;
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing()||dialog!=preview||!preview.isShowing())return;
                button.setEnabled(true);button.setText("Share PDF");
                if(!active||!reportCurrent(report.period))return;
                if(result!=null)chooseReportApp(result);
                else say("Could not prepare the PDF. Try sharing the text summary.");
            });
        },"TakaBook report").start();
    }
    void handle(String cmd,View v){
        Object tag=v.getTag();
        try{
            switch(cmd){
            case "Home":case "History":case "Budget":case "More":go(cmd);break;
            case "prev":case "next":case "today":month=cmd.equals("today")?today().substring(0,7):step(month,cmd.equals("prev")?-1:1,1).substring(0,7);all=false;draw();break;
            case "chooseMonth":MonthPicker.show(this,month,value->{month=value;all=false;draw();});break;
            case "manageHome":manageHome();break;
            case "sync":devices();break;
            case "updates":updates.check();break;
            case "installUpdate":updates.install();break;
            case "installAccess":updates.requestAccess();break;
            case "laterUpdate":updates.later();break;
            case "alerts":updates.alerts();break;
            case "skipAlerts":updates.skipAlerts();break;
            case "google":beginGoogle();break;
            case "offline":
                getPreferences(MODE_PRIVATE).edit().putBoolean(USED_OFFLINE,true).apply();
                loginMessage="";draw();break;
            case "useCode":loginMessage="";pairForm(panel("Pair this phone"));break;
            case "close":close();break;
            case "pair":{
                String code=value((EditText)tag).toUpperCase(Locale.ROOT).replaceAll("[\\s-]","");
                if(!code.matches("[A-F0-9]{16}")){say("Check the code length and characters.");return;}
                loginMessage="";close();sync(code,0);break;
            }
            case "unlink":case "retry":case "mine":case "theirs":close();sync(cmd.equals("unlink")?"unlink":null,cmd.equals("mine")?1:cmd.equals("theirs")?2:0);break;
            case "new":case "expense":case "income":case "transfer":entry(null,cmd.equals("new")?"expense":cmd,false,null);break;
            case "switch":switchEntryType((String)tag);break;
            case "pin":entry(null,"expense",false,(JSONObject)tag);break;
            case "edit":case "planEdit":entry((JSONObject)tag,s((JSONObject)tag,"type"),cmd.equals("planEdit"),null);break;
            case "save":case "again":saveEntry(cmd.equals("again"));break;
            case "delete":confirmDelete(form.original,form.old,form.plan?"plans":"rows");break;
            case "account":case "accountEdit":accountForm((JSONObject)tag);break;
            case "newBudget":case "budgetEdit":budgetForm((JSONObject)tag);break;
            case "savedItems":new SavedItemsDialog().open();break;
            case "entryStandard":entryStandards(false);break;
            case "maskBalances":toggleBalances();break;
            case "visibility":new VisibilityDialog().open();break;
            case "arrange":new OrderDialog().open();break;
            case "accountHistory":historyAccount=(String)tag;all=false;search="";filter="";go("History");break;
            case "clearAccount":historyAccount="";go("History");break;
            case "range":all=!all;go("History");break;
            case "filter":filter=filter.isEmpty()?"expense":filter.equals("expense")?"income":filter.equals("income")?"transfer":"";go("History");break;
            case "load":limit+=50;showResults();break;
            case "report":case "year":report(cmd.equals("year"));break;
            case "shareReport":previewReport((String)tag,false);break;
            case "sharePdf":shareReportPdf((ReportShare)tag,(TextView)v);break;
            case "shareText":{
                ReportShare report=(ReportShare)tag;
                if(reportCurrent(report.period))chooseReportApp(report.textIntent());
                break;
            }
            case "plan":entry(null,"expense",true,null);break;
            case "pay":{
                JSONObject b=copy(book),p=copy((JSONObject)tag),x=copy(p);
                String d=s(p,"d");set(x,"id","paid-"+s(p,"id")+"-"+d);set(x,"d",today());x.remove("day");
                set(p,"d",step(d.substring(0,7),1,p.optInt("day")));replace(b,"plans",p,false);replace(b,"rows",x,false);apply(book,b);break;
            }
            case "backup":{
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE,"TakaBook-"+today()+".json");startActivityForResult(i,12);break;
            }
            }
        }catch(Exception e){say("Check the amount or calculation and try again.");}
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==UpdatePanel.INSTALL_ACCESS){updates.accessResult();return;}
        if(code!=12||result!=RESULT_OK||data==null||data.getData()==null)return;
        try{OutputStream f=getContentResolver().openOutputStream(data.getData());
            try{f.write(book.toString().getBytes("UTF-8"));}finally{f.close();}say("Backup saved. Keep this file private.");
        }catch(Exception e){say("Could not save backup.");}
    }
}
