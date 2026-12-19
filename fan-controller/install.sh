#!/bin/sh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Installing Zyxel NBG7815 Fan Controller & LuCI GUI..."

mkdir -p /usr/sbin /etc/init.d /etc/config \
         /www/luci-static/resources/view/status \
         /usr/share/luci/menu.d \
         /usr/share/rpcd/acl.d

cp "$SCRIPT_DIR/usr/sbin/fanctl" /usr/sbin/fanctl
cp "$SCRIPT_DIR/usr/sbin/fanctld" /usr/sbin/fanctld
cp "$SCRIPT_DIR/usr/sbin/fanctl_status" /usr/sbin/fanctl_status
cp "$SCRIPT_DIR/etc/init.d/fanctld" /etc/init.d/fanctld

if [ ! -f /etc/config/fanctl ]; then
    cp "$SCRIPT_DIR/etc/config/fanctl" /etc/config/fanctl
else
    echo "Keeping existing /etc/config/fanctl"
fi

cp "$SCRIPT_DIR/www/luci-static/resources/view/status/fan.js" /www/luci-static/resources/view/status/fan.js
cp "$SCRIPT_DIR/usr/share/luci/menu.d/luci-app-fancontrol.json" /usr/share/luci/menu.d/luci-app-fancontrol.json
cp "$SCRIPT_DIR/usr/share/rpcd/acl.d/luci-app-fancontrol.json" /usr/share/rpcd/acl.d/luci-app-fancontrol.json

chmod +x /usr/sbin/fanctl /usr/sbin/fanctld /usr/sbin/fanctl_status /etc/init.d/fanctld

/etc/init.d/fanctld enable
/etc/init.d/fanctld restart

rm -f /tmp/luci-indexcache* /tmp/luci-modulecache*
/etc/init.d/rpcd restart
/etc/init.d/uhttpd restart

echo ""
echo "Done! Fan Controller installed."
echo "  CLI:  fanctl status | fanctl on | fanctl off"
echo "  LuCI: Status -> Fan Control"
