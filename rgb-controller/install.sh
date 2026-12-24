#!/bin/sh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Installing Zyxel NBG7815 RGB Controller & LuCI GUI..."

if ! command -v i2cset >/dev/null 2>&1; then
    echo "Installing i2c-tools..."
    apk add i2c-tools 2>/dev/null || { opkg update && opkg install i2c-tools; }
fi

mkdir -p /usr/sbin /etc/init.d /etc/config \
         /www/luci-static/resources/view/status \
         /usr/share/luci/menu.d \
         /usr/share/rpcd/acl.d

cp "$SCRIPT_DIR/usr/sbin/rgbctl" /usr/sbin/rgbctl
cp "$SCRIPT_DIR/etc/init.d/rgbctl" /etc/init.d/rgbctl

if [ ! -f /etc/config/rgbctl ]; then
    cp "$SCRIPT_DIR/etc/config/rgbctl" /etc/config/rgbctl
else
    echo "Keeping existing /etc/config/rgbctl"
fi

cp "$SCRIPT_DIR/www/luci-static/resources/view/status/rgb.js" /www/luci-static/resources/view/status/rgb.js
cp "$SCRIPT_DIR/usr/share/luci/menu.d/luci-app-rgbcontrol.json" /usr/share/luci/menu.d/luci-app-rgbcontrol.json
cp "$SCRIPT_DIR/usr/share/rpcd/acl.d/luci-app-rgbcontrol.json" /usr/share/rpcd/acl.d/luci-app-rgbcontrol.json

chmod +x /usr/sbin/rgbctl /etc/init.d/rgbctl

/etc/init.d/rgbctl enable
/etc/init.d/rgbctl start

rm -f /tmp/luci-indexcache* /tmp/luci-modulecache*
/etc/init.d/rpcd restart
/etc/init.d/uhttpd restart

echo ""
echo "Done! RGB Controller installed."
echo "  CLI:  rgbctl cyan | red | green | blue | purple | amber | white | off | set R G B"
echo "  LuCI: Status -> RGB Control"
