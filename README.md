# MEULO TV

MEULO TV is a feature-rich, modern Smart TV & Web IPTV player designed for live TV streaming, EPG TV guides, VOD movies & series, Android TV D-Pad remote navigation, direct numeric channel tuning, DVR recording, voice control, and robust stream repair & CORS proxying.

## Features
- **Collapsible Master Navigation Sidebar**: Quick access to TV Guide, On-Demand Movies, TV Shows, DVR Recordings, Favorites ("My list"), and Settings.
- **Full-Width Stretched EPG Guide**: Real-time program schedules with category filters and quick search.
- **Android TV D-Pad & Remote Navigation**: Full keyboard / D-Pad spatial navigation support.
- **Direct Numeric Channel Tuning**: Type channel numbers (0–9) directly on keyboard or remote to tune instantly.
- **DVR Recording & VOD Catalogs**: Record live broadcasts or browse on-demand media.
- **Robust Stream Repair & CORS Proxying**: Built-in backend proxy (`server.ts`) and HLS/TS stream transcoding.

---

## Building the Android APK

This project is configured with **Capacitor** for Android APK generation and includes a GitHub Actions workflow to automatically build your APK.

### Local APK Build Instructions
1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the web app:
   ```bash
   npm run build
   ```
3. Initialize/Sync Capacitor Android:
   ```bash
   npx cap add android
   npx cap copy android
   ```
4. Open Android Studio to build and export your APK:
   ```bash
   npx cap open android
   ```
   *(Or run `./gradlew assembleDebug` inside the `android` folder)*

---

## Pushing to GitHub

1. Initialize git (if not already initialized):
   ```bash
   git init
   git add .
   git commit -m "Initial commit: MEULO TV IPTV Player with Android APK & GitHub Actions"
   ```
2. Link your remote repository and push:
   ```bash
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/MEULO-TV.git
   git push -u origin main
   ```

Once pushed, GitHub Actions will automatically run the build workflow and generate the Android Debug APK (`app-debug.apk`) as a downloadable artifact!
