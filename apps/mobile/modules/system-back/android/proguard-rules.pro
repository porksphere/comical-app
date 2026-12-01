# SystemBackModule finds React Native's back callback by its field name.
-keepclassmembers class com.facebook.react.ReactActivity {
  private final androidx.activity.OnBackPressedCallback mBackPressedCallback;
}
