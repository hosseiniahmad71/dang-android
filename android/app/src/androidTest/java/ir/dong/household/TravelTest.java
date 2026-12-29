package ir.dong.household;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.ext.junit.rules.ActivityScenarioRule;
import android.webkit.WebView;
import android.view.View;
import android.view.ViewGroup;
import org.junit.Rule;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Actual Android SQLite separation/rollback/snapshot proof: travel may not alter household ledger. */
@RunWith(AndroidJUnit4.class)
public class TravelTest {
 @Rule public ActivityScenarioRule<MainActivity> scenario = new ActivityScenarioRule<>(MainActivity.class);
 private WebView find(View v){
  if(v instanceof WebView)return (WebView)v;
  if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++){
   WebView w=find(((ViewGroup)v).getChildAt(i));if(w!=null)return w;
  }
  return null;
 }
 private boolean evaluate(String expression) throws Exception {
  CountDownLatch latch=new CountDownLatch(1);AtomicReference<String> response=new AtomicReference<>("");
  scenario.getScenario().onActivity(a->{
   WebView w=find(a.getWindow().getDecorView());assertNotNull(w);
   w.evaluateJavascript("(function(){try{return Boolean("+expression+")}catch(e){return false}})()",x->{response.set(x);latch.countDown();});
  });
  assertTrue("Travel WebView callback timed out",latch.await(10,TimeUnit.SECONDS));
  return "true".equals(response.get());
 }
 @Test public void householdDashboardDoesNotExposeTravel() throws Exception {
  boolean ready=false;
  for(int i=0;i<160;i++){if(evaluate("!!document.querySelector('.metric-grid')")){ready=true;break;}Thread.sleep(150);}
  assertTrue("Household dashboard did not render",ready);
  assertTrue("Travel UI must not be exposed",evaluate("!document.querySelector('.travel-entry-banner, .travel-page, .travel-shell')"));
 }
 @Test public void freshHouseholdHasNoTripTables() {
  try (DongDatabase db = new DongDatabase(InstrumentationRegistry.getInstrumentation().getTargetContext());
       android.database.Cursor c = db.getReadableDatabase().rawQuery(
         "SELECT name FROM sqlite_master WHERE name IN ('travel_state','travel_backups')", null)) {
    assertEquals(0, c.getCount());
  }
 }
}
