# SteadyHand 1.2.0

SteadyHand now steadies the whole computer on Mac and Linux too, not only on Windows.

| Download | Works on | Version |
| --- | --- | --- |
| **steadyhand-windows.zip** | 64-bit Windows 10 (1709 or later) and 11 | 1.1.0 |
| **steadyhand-mac.dmg** | macOS 12 or later, Apple silicon and Intel | 1.2.0 |
| **steadyhand-linux-x86_64.deb** | Ubuntu 22.04, Debian 12, Linux Mint 21 or later | 1.2.0 |
| **steadyhand-linux-x86_64.AppImage** | Other Linux systems, such as Fedora, Arch and openSUSE | 1.2.0 |
| **steadyhand-linux-arm64.deb**, **.AppImage** | The same Linux systems on ARM computers | 1.2.0 |
| **steadyhand-extension.zip** | Web pages in Chrome, Edge, Brave and other Chromium browsers, 120 or later | 1.1.0 |

The [web app](https://sohamkhrt.github.io/steadyhand/app/) needs no download.

### New

- **Mac and Linux apps**, with the same filter and window as the Windows app.
- **Auto-click in every version.** Rest the pointer and it clicks for you, after 2 seconds or another time you choose. It is off until you switch it on.

### Install

**Windows:** unzip and open `SteadyHand.exe`. It is not code-signed, so Windows warns first: choose **More info**, then **Run anyway**. Press **Turn on**.

**Mac:** open the `.dmg` and drag SteadyHand into Applications. It is not signed with an Apple certificate, so macOS stops it the first time: choose **Open Anyway** in **System Settings > Privacy & Security**. Press **Allow access**, switch SteadyHand on under **Accessibility**, then press **Turn on**.

**Linux:** open the `.deb`, or run `sudo apt install ./steadyhand-linux-x86_64.deb`. For the AppImage, allow it to run in its file properties, open it and press **Allow access** once. Then press **Turn on**.

**Extension:** unzip, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the unzipped folder.

The [Mac and Linux guide](https://github.com/Sohamkhrt/steadyhand/tree/main/steadyhand-desktop#readme) has shortcuts and limits.

### Good to know

Tested with simulated tremor, not yet with people who have one. The Mac and Linux apps were tested on GitHub's machines (macOS 15 and 26, Ubuntu 24.04), not yet with a physical mouse or trackpad, and the ARM Linux app has been built but not run. The Windows app has been tested under Wine, not yet on a real Windows PC. SteadyHand is an assistive tool, not a medical device.
