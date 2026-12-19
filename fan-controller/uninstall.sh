#!/bin/sh

echo "Uninstalling Zyxel NBG7815 Fan Controller..."

/etc/init.d/fanctld stop 2>/dev/null || true
/etc/init.d/fanctld disable 2>/dev/null || true

rm -f /usr/sbin/fanctl /usr/sbin/fanctld /usr/sbin/fanctl_status \
      /etc/init.d/fanctld \
      /www/luci-static/resources/view/status/fan.js \
      /usr/share/luci/menu.d/luci-app-fancontrol.json \
      /usr/share/rpcd/acl.d/luci-app-fancontrol.json

rm -f /tmp/luci-indexcache* /tmp/luci-modulecache*
/etc/init.d/rpcd restart 2>/dev/null || true
/etc/init.d/uhttpd restart 2>/dev/null || true

echo "Removed. (/etc/config/fanctl kept; delete it manually if you want a full cleanup.)"
