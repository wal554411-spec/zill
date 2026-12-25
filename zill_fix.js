// إصلاح تعارض androidx.browser. شغّله داخل مجلد zill
const fs=require('fs'),y='.github/workflows/apk.yml';
let s=fs.readFileSync(y,'utf8');
if(s.includes('browser.gradle')){console.log('مطبّق من قبل');process.exit(0)}
if(!s.includes('./gradlew '))throw new Error('لم أجد ./gradlew في '+y);
s=s.replace(/\.\/gradlew /g,'./gradlew -I "$GITHUB_WORKSPACE/browser.gradle" ');
fs.writeFileSync('browser.gradle',`allprojects {
  configurations.all {
    resolutionStrategy.force 'androidx.browser:browser:1.8.0'
  }
}
`);
fs.writeFileSync(y,s);
console.log('تم ✅');
