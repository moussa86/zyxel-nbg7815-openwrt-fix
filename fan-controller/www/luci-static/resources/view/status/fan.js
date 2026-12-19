'use strict';
'require view';
'require form';
'require fs';
'require poll';
'require ui';
'require uci';

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('fanctl'),
			fs.exec('/usr/sbin/fanctl_status').catch(function() { return { stdout: '{}' }; })
		]);
	},

	render: function(data) {
		let fan_info = {};
		try {
			fan_info = JSON.parse(data[1].stdout || '{}');
		} catch (e) {}

		let m, s, o;

		m = new form.Map('fanctl', _('Fan & Thermal Controller'),
			_('Control the internal cooling fan and monitor live system temperatures for the Zyxel Armor G5.'));

		// Status card section
		s = m.section(form.NamedSection, 'general', 'fanctl', _('Current Status & Live Monitoring'));
		s.anonymous = true;

		// Fan Status dummy value
		o = s.option(form.DummyValue, '_status', _('Fan Power State'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			let is_on = (fan_info.fan_state === 'ON');
			let badge = is_on ?
				'<span class="badge" style="background:#28a745;color:#fff;padding:6px 14px;border-radius:12px;font-weight:bold;font-size:13px;">● FAN ACTIVE (SPINNING)</span>' :
				'<span class="badge" style="background:#6c757d;color:#fff;padding:6px 14px;border-radius:12px;font-weight:bold;font-size:13px;">○ FAN STOPPED</span>';
			return '<div id="fan-status-badge">' + badge + '</div>';
		};

		// Real-time max temp
		o = s.option(form.DummyValue, '_maxtemp', _('Peak Temperature'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			let temp = fan_info.max_temp || '--';
			let color = (temp >= 75) ? '#dc3545' : (temp >= 65 ? '#fd7e14' : '#28a745');
			return '<span id="fan-max-temp" style="font-size:16px;font-weight:bold;color:' + color + ';">' + temp + '°C</span>';
		};

		// Detailed temperatures table
		o = s.option(form.DummyValue, '_sensors', _('Hardware Sensors'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			let html = '<div id="fan-sensors-table" style="max-width:600px;">';
			let sensors = fan_info.sensors || [];
			for (let i = 0; i < sensors.length; i++) {
				let sens = sensors[i];
				let pct = Math.min(Math.max((sens.temp / 100) * 100, 10), 100);
				let color = (sens.temp >= 75) ? '#dc3545' : (sens.temp >= 65 ? '#fd7e14' : '#28a745');
				html += '<div style="margin-bottom:6px;">' +
					'<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">' +
						'<span>' + sens.name + '</span>' +
						'<span style="font-weight:bold;color:' + color + ';">' + sens.temp + '°C</span>' +
					'</div>' +
					'<div style="background:#e9ecef;border-radius:4px;height:8px;overflow:hidden;">' +
						'<div style="background:' + color + ';width:' + pct + '%;height:100%;"></div>' +
					'</div>' +
				'</div>';
			}
			html += '</div>';
			return html;
		};

		// Manual Controls
		o = s.option(form.DummyValue, '_manual', _('Quick Actions'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return '<div class="cbi-value-field">' +
				'<button class="cbi-button cbi-button-action" style="margin-right:10px;" id="btn-fan-on">Turn Fan ON (100%)</button>' +
				'<button class="cbi-button cbi-button-neutral" id="btn-fan-off">Turn Fan OFF</button>' +
			'</div>';
		};

		// Settings Section
		s = m.section(form.NamedSection, 'general', 'fanctl', _('Fan Speed & Cooling Mode'));
		s.anonymous = true;

		o = s.option(form.ListValue, 'profile', _('Cooling Profile / Speed'));
		o.value('fast', _('Fast (Aggressive Cooling: Fan on at 55°C, off at 48°C)'));
		o.value('medium', _('Medium (Balanced: Fan on at 65°C, off at 55°C) [Recommended]'));
		o.value('slow', _('Slow (Silent: Fan on at 75°C, off at 65°C)'));
		o.value('always_on', _('Always ON (Continuous 100% Full Speed)'));
		o.value('always_off', _('Always OFF (Manual Stopped)'));
		o.default = 'medium';

		o = s.option(form.Flag, 'enabled', _('Enable Thermal Control Daemon'));
		o.default = o.enabled;
		o.rmempty = false;

		return m.render().then(function(node) {
			let btnOn = node.querySelector('#btn-fan-on');
			if (btnOn) {
				btnOn.addEventListener('click', function(ev) {
					ev.preventDefault();
					fs.exec('/usr/sbin/fanctl', ['on']).then(function() {
						ui.addNotification(null, E('p', _('Fan turned ON (100% speed)')), 'info');
					});
				});
			}

			let btnOff = node.querySelector('#btn-fan-off');
			if (btnOff) {
				btnOff.addEventListener('click', function(ev) {
					ev.preventDefault();
					fs.exec('/usr/sbin/fanctl', ['off']).then(function() {
						ui.addNotification(null, E('p', _('Fan turned OFF')), 'info');
					});
				});
			}

			poll.add(function() {
				return fs.exec('/usr/sbin/fanctl_status').then(function(res) {
					try {
						let info = JSON.parse(res.stdout || '{}');
						let badgeEl = node.querySelector('#fan-status-badge');
						if (badgeEl) {
							let is_on = (info.fan_state === 'ON');
							badgeEl.innerHTML = is_on ?
								'<span class="badge" style="background:#28a745;color:#fff;padding:6px 14px;border-radius:12px;font-weight:bold;font-size:13px;">● FAN ACTIVE (SPINNING)</span>' :
								'<span class="badge" style="background:#6c757d;color:#fff;padding:6px 14px;border-radius:12px;font-weight:bold;font-size:13px;">○ FAN STOPPED</span>';
						}
						let maxEl = node.querySelector('#fan-max-temp');
						if (maxEl && info.max_temp) {
							let c = (info.max_temp >= 75) ? '#dc3545' : (info.max_temp >= 65 ? '#fd7e14' : '#28a745');
							maxEl.textContent = info.max_temp + '°C';
							maxEl.style.color = c;
						}
						let tableEl = node.querySelector('#fan-sensors-table');
						if (tableEl && info.sensors) {
							let html = '';
							for (let i = 0; i < info.sensors.length; i++) {
								let sens = info.sensors[i];
								let pct = Math.min(Math.max((sens.temp / 100) * 100, 10), 100);
								let color = (sens.temp >= 75) ? '#dc3545' : (sens.temp >= 65 ? '#fd7e14' : '#28a745');
								html += '<div style="margin-bottom:6px;">' +
									'<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">' +
										'<span>' + sens.name + '</span>' +
										'<span style="font-weight:bold;color:' + color + ';">' + sens.temp + '°C</span>' +
									'</div>' +
									'<div style="background:#e9ecef;border-radius:4px;height:8px;overflow:hidden;">' +
										'<div style="background:' + color + ';width:' + pct + '%;height:100%;"></div>' +
									'</div>' +
								'</div>';
							}
							tableEl.innerHTML = html;
						}
					} catch (e) {}
				});
			}, 3);

			return node;
		});
	}
});
