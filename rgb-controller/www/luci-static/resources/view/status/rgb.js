'use strict';
'require view';
'require form';
'require fs';
'require ui';
'require uci';

function toHex(n) {
	let v = Math.min(255, Math.max(0, parseInt(n, 10) || 0));
	return ('0' + v.toString(16)).slice(-2);
}

function hexToRgb(hex) {
	let h = String(hex || '#0080ff').replace('#', '');
	if (h.length !== 6) return { r: 0, g: 128, b: 255 };
	return {
		r: parseInt(h.slice(0, 2), 16) || 0,
		g: parseInt(h.slice(2, 4), 16) || 0,
		b: parseInt(h.slice(4, 6), 16) || 0
	};
}

return view.extend({
	load: function() {
		return uci.load('rgbctl');
	},

	render: function() {
		let curR = parseInt(uci.get('rgbctl', 'general', 'red'), 10);
		let curG = parseInt(uci.get('rgbctl', 'general', 'green'), 10);
		let curB = parseInt(uci.get('rgbctl', 'general', 'blue'), 10);
		if (isNaN(curR)) curR = 0;
		if (isNaN(curG)) curG = 128;
		if (isNaN(curB)) curB = 255;
		let curHex = '#' + toHex(curR) + toHex(curG) + toHex(curB);

		let m, s, o;

		m = new form.Map('rgbctl', _('RGB Light Bar Controller'),
			_('Control the Zyxel NBG7815 (Armor G5) front RGB light bar directly over I2C (3x TI LP5569 at 0x32, 0x35, 0x40).'));

		s = m.section(form.NamedSection, 'general', 'rgbctl', _('Live Color Picker & Presets'));
		s.anonymous = true;

		o = s.option(form.DummyValue, '_picker', _('Color Preview & Picker'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			return '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
				'<input type="color" id="rgb-color-picker" value="' + curHex + '" style="width:64px;height:40px;border:none;cursor:pointer;background:none;padding:0;">' +
				'<button class="cbi-button cbi-button-action" id="btn-rgb-apply">Apply Color Now</button>' +
				'<button class="cbi-button cbi-button-neutral" id="btn-rgb-off">Turn OFF</button>' +
				'<span id="rgb-current-label" style="font-family:monospace;font-size:13px;">' + curHex.toUpperCase() + ' (' + curR + ', ' + curG + ', ' + curB + ')</span>' +
			'</div>';
		};

		o = s.option(form.DummyValue, '_presets', _('Quick Presets'));
		o.rawhtml = true;
		o.cfgvalue = function() {
			const presets = [
				{ name: 'Cyan',   r: 0,   g: 128, b: 255, bg: '#0080ff' },
				{ name: 'Blue',   r: 0,   g: 0,   b: 255, bg: '#0000ff' },
				{ name: 'Green',  r: 0,   g: 255, b: 0,   bg: '#00c853' },
				{ name: 'Red',    r: 255, g: 0,   b: 0,   bg: '#e53935' },
				{ name: 'Purple', r: 160, g: 0,   b: 255, bg: '#a000ff' },
				{ name: 'Amber',  r: 255, g: 120, b: 0,   bg: '#ff7800' },
				{ name: 'White',  r: 255, g: 255, b: 255, bg: '#f5f5f5', dark: true }
			];
			let html = '<div style="display:flex;gap:8px;flex-wrap:wrap;">';
			presets.forEach(function(p) {
				let fg = p.dark ? '#222' : '#fff';
				html += '<button class="cbi-button rgb-preset-btn" data-r="' + p.r + '" data-g="' + p.g + '" data-b="' + p.b + '" ' +
					'style="background:' + p.bg + ';color:' + fg + ';border:1px solid #999;font-weight:bold;">' + p.name + '</button>';
			});
			html += '</div>';
			return html;
		};

		s = m.section(form.NamedSection, 'general', 'rgbctl', _('Saved Boot Settings'));
		s.anonymous = true;

		o = s.option(form.Flag, 'enabled', _('Enable RGB Light on Boot'));
		o.default = o.enabled;
		o.rmempty = false;

		o = s.option(form.Value, 'red', _('Red (0–255)'));
		o.datatype = 'range(0,255)';
		o.default = '0';

		o = s.option(form.Value, 'green', _('Green (0–255)'));
		o.datatype = 'range(0,255)';
		o.default = '128';

		o = s.option(form.Value, 'blue', _('Blue (0–255)'));
		o.datatype = 'range(0,255)';
		o.default = '255';

		return m.render().then(function(node) {
			let picker = node.querySelector('#rgb-color-picker');
			let label = node.querySelector('#rgb-current-label');

			function applyRgb(r, g, b) {
				let hex = '#' + toHex(r) + toHex(g) + toHex(b);
				if (picker) picker.value = hex;
				if (label) label.textContent = hex.toUpperCase() + ' (' + r + ', ' + g + ', ' + b + ')';
				return fs.exec('/usr/sbin/rgbctl', ['set', String(r), String(g), String(b)]).then(function() {
					ui.addNotification(null, E('p', _('RGB color updated to ') + hex.toUpperCase()), 'info');
				});
			}

			let btnApply = node.querySelector('#btn-rgb-apply');
			if (btnApply && picker) {
				btnApply.addEventListener('click', function(ev) {
					ev.preventDefault();
					let c = hexToRgb(picker.value);
					applyRgb(c.r, c.g, c.b);
				});
			}

			let btnOff = node.querySelector('#btn-rgb-off');
			if (btnOff) {
				btnOff.addEventListener('click', function(ev) {
					ev.preventDefault();
					applyRgb(0, 0, 0);
				});
			}

			node.querySelectorAll('.rgb-preset-btn').forEach(function(btn) {
				btn.addEventListener('click', function(ev) {
					ev.preventDefault();
					applyRgb(
						parseInt(btn.getAttribute('data-r'), 10),
						parseInt(btn.getAttribute('data-g'), 10),
						parseInt(btn.getAttribute('data-b'), 10)
					);
				});
			});

			return node;
		});
	}
});
