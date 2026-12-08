/* CSV, Excel (.xlsx) and file download helpers. No external libraries. */
(function (root) {
  'use strict';

  // Text starting with = + - @ would run as a formula in Excel ("CSV injection"), so prefix it.
  const safeText = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);

  function toCSV(rows) {
    return rows.map((row) => row.map((cell) => {
      const v = String(safeText(cell === null || cell === undefined ? '' : cell));
      return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(',')).join('\r\n');
  }

  const xml = (v) => String(v)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function colName(i) {
    let s = '';
    for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  function sheetXML(rows) {
    const body = rows.map((row, r) => '<row r="' + (r + 1) + '">' + row.map((v, c) => {
      const ref = colName(c) + (r + 1);
      if (typeof v === 'number') return '<c r="' + ref + '"><v>' + v + '</v></c>';
      // Inline strings are never evaluated as formulas.
      return '<c r="' + ref + '" t="inlineStr"' + (r === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' +
        xml(v === null || v === undefined ? '' : v) + '</t></is></c>';
    }).join('') + '</row>').join('');
    const cols = (rows[0] || []).map((h, i) =>
      '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (String(h).length > 10 ? 22 : 16) + '" customWidth="1"/>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + body + '</sheetData></worksheet>';
  }

  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /* An .xlsx file is a ZIP of XML files. This writes an uncompressed ZIP. */
  function zip(files) {
    const enc = new TextEncoder();
    const parts = []; const central = [];
    let offset = 0;
    const header = (size, fill) => {
      const v = new DataView(new ArrayBuffer(size));
      fill((o, x) => v.setUint16(o, x, true), (o, x) => v.setUint32(o, x, true));
      return new Uint8Array(v.buffer);
    };
    for (const [name, content] of files) {
      const n = enc.encode(name); const data = enc.encode(content); const crc = crc32(data);
      const local = header(30, (u16, u32) => {
        u32(0, 0x04034b50); u16(4, 20); u16(12, 33); u32(14, crc); u32(18, data.length); u32(22, data.length); u16(26, n.length);
      });
      central.push(header(46, (u16, u32) => {
        u32(0, 0x02014b50); u16(4, 20); u16(6, 20); u16(14, 33); u32(16, crc); u32(20, data.length);
        u32(24, data.length); u16(28, n.length); u32(42, offset);
      }), n);
      parts.push(local, n, data);
      offset += local.length + n.length + data.length;
    }
    const cdSize = central.reduce((t, p) => t + p.length, 0);
    const end = header(22, (u16, u32) => {
      u32(0, 0x06054b50); u16(8, files.length); u16(10, files.length); u32(12, cdSize); u32(16, offset);
    });
    const all = parts.concat(central, [end]);
    const out = new Uint8Array(all.reduce((t, p) => t + p.length, 0));
    let pos = 0;
    for (const p of all) { out.set(p, pos); pos += p.length; }
    return out;
  }

  /** sheets: [{name, rows}] */
  function toXLSX(sheets) {
    const used = new Set();
    const names = sheets.map((s) => {
      const base = s.name.replace(/[\\/?*[\]:']/g, ' ').slice(0, 28).trim() || 'Sheet';
      let n = base; let i = 2;
      while (used.has(n.toLowerCase())) n = base + ' ' + i++;
      used.add(n.toLowerCase());
      return n;
    });
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const files = [
      ['[Content_Types].xml', head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + ct + '.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="' + ct + '.styles+xml"/>' +
        sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + ct + '.worksheet+xml"/>').join('') +
        '</Types>'],
      ['_rels/.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + rel + '"><sheets>' +
        names.map((n, i) => '<sheet name="' + xml(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') +
        '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>' +
        '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ];
    sheets.forEach((s, i) => files.push(['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXML(s.rows)]));
    return zip(files);
  }

  function download(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'export';

  const api = {
    toCSV, toXLSX, slug,
    csvFile: (name, rows) => download(slug(name) + '.csv', '﻿' + toCSV(rows), 'text/csv;charset=utf-8'),
    xlsxFile: (name, sheets) => download(slug(name) + '.xlsx', toXLSX(sheets),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    jsonFile: (name, data) => download(name + '.json', JSON.stringify(data, null, 2), 'application/json'),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Exporter = api;
})(typeof window !== 'undefined' ? window : globalThis);
