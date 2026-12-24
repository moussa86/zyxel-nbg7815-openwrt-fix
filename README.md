# Zyxel NBG7815 (Armor G5) — OpenWrt Storage Map Fix & Fan Controller

A complete, tested guide and lightweight toolkit to fix two major issues on the **Zyxel NBG7815 (Armor G5)** running **OpenWrt** (`qualcommax/ipq807x`):

1. **Settings & packages wipe on every reboot** (broken `rootfs_data` GPT partition map — 8 MiB instead of 2.88 GiB).
2. **Internal cooling fan does not run** on official OpenWrt (missing `gpio-fan` binding for **TLMM GPIO 21 / Linux GPIO 533**).
3. **Front RGB light bar does not work properly** on official OpenWrt (missing `lp5569` driver & DTS nodes — controlled directly over `/dev/i2c-0`).

Tested on **OpenWrt 25.12.4** & **25.12.7** (Kernels `6.12.87` / `6.12.122`, `apk` package manager), Zyxel NBG7815 (Qualcomm IPQ8074A, 1 GB RAM, 4 GB eMMC).

---

## Table of Contents

- [Part 1: Broken Storage Map (`rootfs_data`) Fix](#part-1-broken-storage-map-rootfs_data-fix)
  - [Symptoms](#symptoms)
  - [Root Cause](#root-cause)
  - [eMMC Partition Layout](#emmc-partition-layout)
  - [Step-by-Step Repair Guide](#step-by-step-repair-guide)
  - [Verification After Reboot](#verification-after-reboot)
- [Part 2: Internal Cooling Fan Fix + LuCI GUI](#part-2-internal-cooling-fan-fix--luci-gui)
  - [Why the Fan Doesn't Work on Official OpenWrt](#why-the-fan-doesnt-work-on-official-openwrt)
  - [Quick Manual Test (No Install)](#quick-manual-test-no-install)
  - [Install Automatic Fan Daemon & LuCI Web GUI](#install-automatic-fan-daemon--luci-web-gui)
  - [Profiles & CLI Usage](#profiles--cli-usage)
  - [Uninstall](#uninstall)
- [Part 3: Front RGB Light Bar Fix + LuCI GUI](#part-3-front-rgb-light-bar-fix--luci-gui)
- [Credits](#credits)

---

## Part 1: Broken Storage Map (`rootfs_data`) Fix

### Symptoms

- Every time you reboot the router, **all configuration changes, Wi-Fi settings, passwords, and installed packages disappear**.
- `df -h` shows `/` mounted on `tmpfs` (`ramoverlay`) instead of a real persistent overlay partition.
- Boot logs (`dmesg` / `logread`) contain errors like:
  ```text
  mount_root: failed - mount -t jffs2 /dev/mmcblk0p1 /rom/overlay: Invalid argument
  MTD: Attempt to mount non-MTD device "/dev/mmcblk0p1"
  ```

### Root Cause

On the Zyxel NBG7815 eMMC (`/dev/mmcblk0`):

- Partition 1 (`/dev/mmcblk0p1`) is named **`rootfs_data`** in the GPT table, **but it is only 8.0 MiB**.
- When OpenWrt boots for the first time, `libfstools` tries to format `rootfs_data` as **F2FS**:
  ```sh
  mkfs.f2fs -q -f -l rootfs_data /dev/mmcblk0p1
  ```
- **F2FS requires a minimum partition size of ~38–100 MiB**, so formatting fails on the 8 MiB partition.
- `mount_root` then falls back to legacy JFFS2 logic (which also fails because `/dev/mmcblk0p1` is an eMMC block device, not MTD flash).
- Finally, OpenWrt gives up and mounts a temporary **RAM overlay (`tmpfs` at `/tmp/root`)**, so nothing is ever saved to disk.

Meanwhile, **Partition 11 (`/dev/mmcblk0p11`, originally named `appdata`)** sits completely unused with **~2.88 GiB** of free eMMC space!

### eMMC Partition Layout

```text
/dev/mmcblk0 (4 GB eMMC)
├── p1   :   8.0 MiB  — formerly "rootfs_data"  → rename to "data_8m"
├── p3   :   6.0 MiB  — 0:HLOS       (kernel slot A)
├── p4   :  60.0 MiB  — rootfs       (SquashFS slot A)
├── p7   :   6.0 MiB  — 0:HLOS_1     (kernel slot B)
├── p8   :  60.0 MiB  — rootfs_1     (SquashFS slot B)
├── p10  : 512.0 MiB  — nbg
└── p11  :  ~2.8 GiB  — formerly "appdata"      → rename to "rootfs_data" (ext4 overlay)
```

### Step-by-Step Repair Guide

> **WARNING:** Editing GPT partition tables can brick a device if you modify the wrong partition.
> 1. **Double-check your partition numbers and sizes** before running `sgdisk`.
> 2. **Always back up your GPT table first** and copy the backup off the router to your PC.

#### 1. Verify your current partition table

SSH into your router and inspect `/dev/mmcblk0`:

```sh
ssh root@192.168.1.1
# (replace with your router IP if different)

df -h
sgdisk -p /dev/mmcblk0
```

Confirm that:
- Partition **1** is ~`8.0 MiB` and named `rootfs_data`.
- Partition **11** is ~`2.8 GiB` and named `appdata`.

*(If `sgdisk` or `mkfs.ext4` are missing, install them first with `apk add sgdisk e2fsprogs` on OpenWrt 25.12+, or `opkg update && opkg install sgdisk e2fsprogs` on older releases.)*

#### 2. Back up your GPT table (and copy it to your PC!)

```sh
sgdisk --backup=/tmp/gpt_backup.bin /dev/mmcblk0
```

From your PC (PowerShell / Linux / macOS), save a copy locally:

```sh
scp -O root@192.168.1.1:/tmp/gpt_backup.bin ./gpt_backup.bin
```

#### 3. Swap the `rootfs_data` GPT label from Partition 1 to Partition 11

```sh
# Rename the tiny 8 MiB partition so OpenWrt stops trying to use it
sgdisk -c 1:data_8m /dev/mmcblk0

# Rename the 2.88 GiB partition to rootfs_data
sgdisk -c 11:rootfs_data /dev/mmcblk0

# Verify the new partition names
sgdisk -p /dev/mmcblk0
```

#### 4. Format Partition 11 as `ext4` labeled `rootfs_data`

```sh
mkfs.ext4 -F -L rootfs_data /dev/mmcblk0p11
```

#### 5. Preserve your current settings onto the new overlay

```sh
mkdir -p /mnt/new_overlay
mount /dev/mmcblk0p11 /mnt/new_overlay

mkdir -p /mnt/new_overlay/upper/etc/config
cp -a /etc/config/network /etc/config/wireless /etc/config/dhcp \
      /etc/config/firewall /etc/config/dropbear \
      /mnt/new_overlay/upper/etc/config/ 2>/dev/null || true

# Also keep a copy of the GPT backup on the new persistent partition
cp /tmp/gpt_backup.bin /mnt/new_overlay/gpt_backup.bin

sync
umount /mnt/new_overlay
```

*(If you want to keep all currently modified `/etc` files instead of just the core configs, you can inspect `/tmp/root/upper` before rebooting.)*

#### 6. Reboot

```sh
reboot
```

### Verification After Reboot

SSH back in and run:

```sh
df -h
```

You should now see `/dev/mmcblk0p11` mounted on `/overlay` and `overlayfs:/overlay` mounted on `/` with **~2.5 GB available**:

```text
Filesystem                Size      Used Available Use% Mounted on
/dev/root                 8.3M      8.3M         0 100% /rom
/dev/mmcblk0p11           2.6G     ...       2.5G   ... /overlay
overlayfs:/overlay        2.6G     ...       2.5G   ... /
```

Test persistence: create a test file (`touch /root/persist_test`), reboot, and verify it is still there.

---

## Part 2: Internal Cooling Fan Fix + LuCI GUI

### Why the Fan Doesn't Work on Official OpenWrt

Official OpenWrt builds for the Zyxel NBG7815 still do not ship a `gpio-fan` device tree binding out of the box, leaving the internal cooling fan unmanaged and turned off. Under heavy routing, Wi-Fi 6, 10G Ethernet, or Docker loads, the IPQ8074A SoC can run quite hot.

The internal fan is wired to Qualcomm **TLMM GPIO 21**:
- Pin controller base (`1000000.pinctrl` / `gpiochip512`): **512**
- Offset: **21**
- Linux sysfs GPIO number: **`512 + 21 = 533`**

> **Hardware note:** The fan is connected to a **binary GPIO switch (ON/OFF)**, not a hardware PWM voltage controller. It cannot spin at 30%/50% RPM natively — so our GUI provides **Slow / Medium / Fast** as smart thermal profiles that control *when* the fan turns on and off based on live temperatures.

### Quick Manual Test (No Install)

You can verify the fan hardware immediately over SSH:

```sh
# Export GPIO 533 (TLMM GPIO 21)
echo 533 > /sys/class/gpio/export
echo out > /sys/class/gpio/gpio533/direction

# Turn fan ON
echo 1 > /sys/class/gpio/gpio533/value

# Turn fan OFF
echo 0 > /sys/class/gpio/gpio533/value
```

### Install Automatic Fan Daemon & LuCI Web GUI

The [`fan-controller/`](./fan-controller) directory includes:

- **`fanctl`** — CLI utility (`on` | `off` | `status` | `get_max_temp`).
- **`fanctld`** — Background `procd` daemon that monitors all thermal sensors (CPU cores 0–3, NSS accelerators, Wi-Fi 2.4G/5G radios, Aquantia 10G PHY, and TMP103 board sensor) and automatically switches the fan on/off with hysteresis.
- **`fanctl_status`** — JSON status generator for the web UI (auto-detects `hwmon` paths by name so it works across kernel versions).
- **LuCI Web Page** — Adds **Status → Fan Control** (and **System → Fan Control**) with:
  - Live fan status badge (`ON` / `OFF`) and peak temperature
  - Real-time temperature bars (auto-refresh every 3 seconds)
  - Cooling profile selector (**Slow / Medium / Fast / Always ON / Always OFF**)
  - One-click **Turn Fan ON (100%)** and **Turn Fan OFF** buttons

#### One-command installation

Copy the `fan-controller` folder to the router (using `-O` for Dropbear legacy SCP) and run `install.sh`:

```sh
# From your PC
scp -O -r ./fan-controller root@192.168.1.1:/tmp/fan-controller

# On the router
ssh root@192.168.1.1 "sh /tmp/fan-controller/install.sh && rm -rf /tmp/fan-controller"
```

Then open LuCI in your browser and navigate to **Status → Fan Control**.

### Profiles & CLI Usage

| Profile | Turn Fan ON | Turn Fan OFF | Best For |
| :--- | :---: | :---: | :--- |
| **Fast** | ≥ 55°C | ≤ 48°C | Aggressive cooling / heavy Docker or 10G load |
| **Medium** *(default)* | ≥ 65°C | ≤ 55°C | Balanced quietness & cooling |
| **Slow** | ≥ 75°C | ≤ 65°C | Silent operation for light workloads |
| **Always ON** | Always | — | Continuous 100% airflow |
| **Always OFF** | — | Always | Manually stopped |

Change profile from SSH with UCI:

```sh
uci set fanctl.general.profile='fast'   # fast | medium | slow | always_on | always_off
uci commit fanctl
/etc/init.d/fanctld reload
```

Check fan state and all sensor temperatures from SSH:

```sh
fanctl status
fanctl on
fanctl off
```

### Uninstall

```sh
sh /tmp/fan-controller/uninstall.sh
```

---

## Part 3: Front RGB Light Bar Fix + LuCI GUI

### Why the RGB Light Bar Doesn't Work on Official OpenWrt

The Zyxel NBG7815 front RGB light bar is driven by **3× Texas Instruments LP5569** 9-channel LED controllers on **`/dev/i2c-0`** (`78b6000.i2c`) at addresses **`0x32`**, **`0x35`**, and **`0x40`** (9 RGB LEDs / 27 PWM channels total).

Official OpenWrt builds do not include `kmod-leds-lp5569` or Device Tree bindings for these chips (`/sys/class/leds/` only shows `mmc0::`), and the chips are left with their internal bootloader engines running (`0x01=0xA8`, `0x02=0xA8`).

Because `i2c-dev` is already built into the kernel, we can control all 3 chips **directly over `/dev/i2c-0`** with **`i2c-tools`** — no custom kernel or firmware required!

### Install RGB Controller & LuCI Web GUI

The [`rgb-controller/`](./rgb-controller) directory includes:

- **`rgbctl`** — CLI tool to stop the LP5569 bootloader engines (`0x01=0x00`, `0x02=0x00`) and set solid RGB colors via PWM registers `0x16`–`0x1E`.
- **`/etc/init.d/rgbctl`** — Boot service (`S98rgbctl`) that restores your saved color automatically on reboot.
- **LuCI Web Page** — Adds **Status → RGB Control** (and **System → RGB Control**) with a live color picker, quick preset buttons (**Cyan / Blue / Green / Red / Purple / Amber / White / Turn OFF**), and saved boot settings.

```sh
# From your PC
scp -O -r ./rgb-controller root@192.168.1.1:/tmp/rgb-controller

# On the router (auto-installs i2c-tools if missing)
ssh root@192.168.1.1 "sh /tmp/rgb-controller/install.sh && rm -rf /tmp/rgb-controller"
```

### CLI Usage

```sh
rgbctl cyan            # or: white | red | green | blue | purple | amber | off
rgbctl set 255 0 128   # custom R G B (0-255)
```

---

## Credits

- **JoeMajor (`moussa86`)** — Hardware testing, diagnostics, and project author.
- **Gemini (Google DeepMind / Antigravity)** — Co-authored root-cause analysis, partition map fix documentation, and the GPIO fan controller & LuCI Web GUI.

## Disclaimer

Modifying GPT partition tables carries a risk of data loss or soft-bricking your router. Verify every partition number and size against your own device before running `sgdisk` or `mkfs.ext4`, and always keep an off-device backup of `gpt_backup.bin`.
