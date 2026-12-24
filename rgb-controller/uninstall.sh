#!/bin/sh

echo "Uninstalling Zyxel NBG7815 RGB Controller..."

/etc/init.d/rgbctl stop 2>/dev/null || true
/etc/init.d/rgbctl disable 2>/dev/null || true

rm -f /usr/sbin/rgbctl /etc/init.d/rgbctl \
      /www/luci-static/resources/view/status/rgb.js \
      /usr/share/luci/menu.d/luci-app-rgbcontrol.json \
      /usr/share/rpcd/acl.d/luci-app-rgbcontrol.json

rm -f /tmp/luci-indexcache* /tmp/luci-modulecache*
/etc/init.d/rpcd restart 2>/dev/null || true
/etc/init.d/uhttpd restart 2>/dev/null || true

echo "Removed. (/etc/config/rgbctl kept; delete it manually if you want a full cleanup.)"
