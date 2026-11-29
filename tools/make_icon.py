"""Render the EMİR DRIVE launcher icon (foreground vector) - no external deps."""
import math

def icon_svg():
    # stylised drift car wedge + neon arc
    return '''<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <!-- neon speed arcs -->
    <path android:fillColor="#00000000" android:strokeColor="#39E6FF" android:strokeWidth="2.2"
        android:strokeAlpha="0.9" android:pathData="M22,74 C34,58 52,50 76,50" />
    <path android:fillColor="#00000000" android:strokeColor="#52FF6E" android:strokeWidth="1.6"
        android:strokeAlpha="0.75" android:pathData="M24,82 C38,68 56,62 80,62" />
    <!-- car body -->
    <path android:fillColor="#E9F6FF"
        android:pathData="M30,66 L40,56 L58,53 L68,57 L78,59 L82,66 L78,70 L32,70 Z" />
    <!-- windows -->
    <path android:fillColor="#0A2233" android:pathData="M43,57 L57,54.6 L62,58 L44,58.4 Z" />
    <!-- underglow -->
    <path android:fillColor="#39E6FF" android:fillAlpha="0.85"
        android:pathData="M32,71 L78,71 L74,74 L36,74 Z" />
    <!-- wheels -->
    <path android:fillColor="#06101E" android:pathData="M40,70 m-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0" />
    <path android:fillColor="#06101E" android:pathData="M70,70 m-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0" />
    <path android:fillColor="#52FF6E" android:pathData="M40,70 m-2.2,0 a2.2,2.2 0 1,0 4.4,0 a2.2,2.2 0 1,0 -4.4,0" />
    <path android:fillColor="#52FF6E" android:pathData="M70,70 m-2.2,0 a2.2,2.2 0 1,0 4.4,0 a2.2,2.2 0 1,0 -4.4,0" />
    <!-- wing -->
    <path android:fillColor="#52FF6E" android:pathData="M26,60 L34,60 L34,62 L26,62 Z" />
</vector>
'''
open('/home/user/game/android/res/drawable/ic_launcher_foreground.xml','w').write(icon_svg())
print('icon written')
