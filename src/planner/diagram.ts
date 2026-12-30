import type { Day, Visual } from './validation';

// Draw at twice the Word display size. The same PNG is embedded in both exports.
export function diagram({ kind, terms, photo, chart }: Visual, example?: Day['example']) {
  if (photo) return photo;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 480;
  const c = canvas.getContext('2d')!;
  const navy = '#183655',
    blue = '#2062ab',
    mint = '#187966',
    gold = '#f5bd58',
    sky = '#dfeeff',
    paper = '#f6f9fc';
  c.fillStyle = paper;
  c.fillRect(0, 0, 1200, 480);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  function line(x: number, y: number, w: number, h: number, color = navy, size = 5) {
    c.strokeStyle = color;
    c.lineWidth = size;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(w, h);
    c.stroke();
  }
  function rect(x: number, y: number, w: number, h: number, color = sky, r = 14) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function circle(x: number, y: number, r: number, color = blue) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function label(text: string, x: number, y: number, size = 32, color = navy, max = 340) {
    c.fillStyle = color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold ' + size + 'px Arial, sans-serif';
    c.fillText(text, x, y, max);
  }
  function arrow(x: number, y: number, w: number, h: number) {
    const a = Math.atan2(h - y, w - x);
    line(x, y, w, h, blue, 7);
    for (const offset of [-0.5, 0.5])
      line(w, h, w - 26 * Math.cos(a + offset), h - 26 * Math.sin(a + offset), blue, 7);
  }
  switch (kind) {
    case 'Data chart': {
      if (!chart) break;
      const { rows, series, type, title } = chart;
      const inks = [blue, mint, '#a45316', '#7444a2', '#a42b59', navy];
      label(title, 600, 40, 36, navy, 1110);
      if (type === 'Pie') {
        const total = rows.reduce((a, r) => a + r.values[0], 0);
        let start = -Math.PI / 2;
        rows.forEach(({ name, values }, i) => {
          const end = start + (2 * Math.PI * values[0]) / total;
          c.beginPath();
          c.moveTo(345, 266);
          c.arc(345, 266, 185, start, end);
          c.closePath();
          c.fillStyle = inks[i];
          c.fill();
          c.strokeStyle = 'white';
          c.lineWidth = 4;
          c.stroke();
          start = end;
          const y = 270 + (i - (rows.length - 1) / 2) * 56;
          rect(658, y - 16, 32, 32, inks[i], 6);
          label(
            name + ' · ' + values[0] + ' (' + Number(((100 * values[0]) / total).toFixed(1)) + '%)',
            920,
            y,
            30,
            navy,
            420,
          );
        });
        break;
      }
      series.forEach((name, i) => {
        const x = 600 + (i - (series.length - 1) / 2) * 395;
        rect(x - 145, 77, 28, 28, inks[i], 4);
        label(name, x + 20, 92, 27, navy, 283);
      });
      const max = Math.max(...rows.flatMap((r) => r.values));
      const step = Math.max(1, Math.ceil(max / 6));
      const top = Math.ceil(max / step) * step;
      const y = (v: number) => 405 - (251 * v) / top;
      for (let v = 0; v <= top; v += step) {
        line(94, y(v), 1150, y(v), v ? '#c0d1e0' : navy, 3);
        label(String(v), 51, y(v), 26, navy, 76);
      }
      const spacing = 1040 / rows.length;
      const width = Math.min(112, (spacing - 50) / series.length);
      rows.forEach(({ name, values }, i) => {
        const center = 100 + spacing * (i + 0.5);
        label(name, center, 443, 29, navy, spacing - 10);
        values.forEach((v, j) => {
          const x = center + (j - (series.length - 1) / 2) * (width + 6);
          if (type === 'Line') {
            if (i) line(x - spacing, y(rows[i - 1].values[0]), x, y(v), blue, 7);
            circle(x, y(v), 11, blue);
          } else rect(x - width / 2, y(v), width, 405 - y(v), inks[j], 3);
          label(String(v), x, y(v) - 23, 27, navy, width);
        });
      });
      break;
    }
    case 'Worked steps': {
      if (!example) break;
      const lines = example.task.split('\n');
      const choices = lines.at(-1)?.split(/\s{3}[B-F]\. /);
      if (
        choices &&
        choices.length >= 2 &&
        choices.length <= 4 &&
        choices.every((c) => c.length < 48) &&
        (lines.at(-2)?.length || 0) < 100
      ) {
        const width = 1140 / choices.length;
        rect(35, 32, 1130, 130, navy, 24);
        const prompt = lines.at(-2) || '';
        const cut = prompt.length > 53 ? prompt.lastIndexOf(' ', 55) : -1;
        if (cut > 0) {
          label(prompt.slice(0, cut), 600, 77, 34, paper, 1060);
          label(prompt.slice(cut + 1), 600, 119, 34, paper, 1060);
        } else label(prompt, 600, 97, 35, paper, 1060);
        line(600, 162, 600, 210);
        line(30 + width / 2, 210, 1170 - width / 2, 210);
        choices.forEach((part, j) => {
          const x = 30 + (j + 0.5) * width;
          const value = part.replace(/^A\. /, '');
          const matches = value === example.answer;
          arrow(x, 210, x, 265);
          rect(x - width / 2 + 9, 275, width - 18, 164, matches ? mint : sky);
          label(
            String.fromCharCode(65 + j) + (matches ? ' · Match' : ''),
            x,
            311,
            28,
            matches ? paper : blue,
            width - 34,
          );
          const split =
            value.length > 17 ? value.lastIndexOf(' ', Math.ceil(value.length / 2) + 4) : -1;
          if (split > 0) {
            label(value.slice(0, split), x, 363, 28, matches ? paper : navy, width - 36);
            label(value.slice(split + 1), x, 399, 28, matches ? paper : navy, width - 36);
          } else label(value, x, 375, 30, matches ? paper : navy, width - 36);
        });
        break;
      }
      const steps = [
        example.task
          .split('\n')
          .reverse()
          .find((line) => !/^A\. /.test(line)) || example.task,
        example.method,
        example.answer,
      ];
      steps.forEach((step, i) => {
        const y = 79 + i * 160;
        const color = [blue, navy, mint][i];
        rect(26, y - 59, 1148, 118, '#e4eef6', 18);
        rect(26, y - 59, 224, 118, color, 18);
        label(['Question', 'Reasoning', 'Result'][i], 138, y, 30, 'white', 211);
        if (i < 2) arrow(138, y + 60, 138, y + 96);
        const lines: string[] = [];
        let size = 32;
        for (; size >= 22; size -= 2) {
          lines.length = 0;
          c.font = 'bold ' + size + 'px Arial, sans-serif';
          for (const word of step.trim().split(/\s+/)) {
            const last = lines.at(-1);
            if (last && c.measureText(last + ' ' + word).width <= 880)
              lines[lines.length - 1] += ' ' + word;
            else lines.push(word);
          }
          if (lines.length * (size + 4) <= 114) break;
        }
        const visible = lines.slice(0, 4);
        if (lines.length > 4) visible[3] += '…';
        visible.forEach((part, j) =>
          label(part, 712, y + (j - (visible.length - 1) / 2) * (size + 4), size, navy, 876),
        );
      });
      break;
    }
    case 'Keyboard':
      rect(67, 38, 1066, 404, navy, 30);
      for (const [row, keys] of ['QWERTYUIOP', 'ASDFGHJKL;', 'ZXCVBNM'].entries()) {
        [...keys].forEach((key, i) => {
          const x = 100 + row * 25 + i * 97,
            y = 65 + row * 92;
          rect(x, y, 84, 78, row === 1 ? gold : paper, 9);
          label(key, x + 42, y + 38, 35);
          if ('FJ'.includes(key)) line(x + 30, y + 65, x + 54, y + 65, navy, 4);
        });
      }
      rect(315, 342, 565, 72, sky);
      label('Spacebar', 600, 378);
      break;
    case 'Computer memory':
      ['RAM', 'ROM'].forEach((name, i) => {
        const x = i ? 884 : 316;
        rect(x - 265, 36, 530, 408, sky, 28);
        label(name, x, 94, 46);
        for (let j = -3; j <= 3; j++) line(x + j * 50, 144, x + j * 50, 278, gold, 20);
        rect(x - 192, 158, 384, 106, navy);
        label(i ? 'Built-in instructions' : 'Work in progress', x, 212, 34, paper);
        label('When power goes off', x, 334, 29);
        label(i ? 'Contents remain' : 'Contents are lost', x, 390, 36, i ? mint : blue);
      });
      break;
    case 'Computer':
      rect(273, 45, 495, 255, navy);
      rect(288, 60, 465, 225, sky);
      rect(492, 295, 54, 42, navy);
      rect(423, 325, 194, 15, navy);
      label('Monitor', 517, 166, 38);
      rect(815, 56, 165, 277, navy);
      rect(837, 90, 121, 24, sky);
      circle(895, 253, 15, gold);
      label('System unit', 900, 383, 30);
      rect(262, 364, 390, 81, blue);
      label('Keyboard', 456, 405, 31, paper);
      rect(696, 347, 68, 97, mint, 38);
      line(731, 350, 731, 381, paper);
      line(681, 396, 646, 396, mint);
      label('Mouse', 732, 463, 24);
      break;
    case 'Fraction strips':
      [1, 2, 4, 8].forEach((n, i) => {
        const y = 50 + i * 104;
        label(i === 0 ? '1 whole' : n / 2 + ' / ' + n, 130, y + 34);
        for (let j = 0; j < n; j++)
          rect(235 + (j * 880) / n, y, 880 / n - 5, 72, i === 0 ? navy : j < n / 2 ? mint : sky, 5);
      });
      break;
    case 'Number line':
      line(55, 250, 1145, 250);
      for (let i = -5; i <= 5; i++) {
        const x = 600 + i * 100;
        line(x, 230, x, 272);
        label(String(i), x, 312, 34, i === 0 ? blue : navy);
      }
      arrow(600, 178, 900, 178);
      label('+3', 750, 128);
      arrow(900, 368, 700, 368);
      label('−2', 800, 418);
      break;
    case 'Clock':
      circle(600, 240, 216, navy);
      circle(600, 240, 207, 'white');
      for (let i = 1; i <= 12; i++) {
        const a = (i * Math.PI) / 6;
        label(String(i), 600 + 172 * Math.sin(a), 240 - 172 * Math.cos(a), 34);
      }
      line(600, 240, 706, 268, navy, 14);
      line(600, 240, 600, 382, blue, 9);
      circle(600, 240, 13, gold);
      label('Hour hand', 200, 154);
      line(112, 202, 288, 202, navy, 14);
      label('Minute hand', 993, 154);
      line(904, 202, 1084, 202, blue, 9);
      break;
    case 'Shapes':
      rect(106, 97, 224, 224, mint, 0);
      rect(420, 135, 335, 186, blue, 0);
      c.beginPath();
      c.moveTo(829, 321);
      c.lineTo(978, 65);
      c.lineTo(1127, 321);
      c.closePath();
      c.fillStyle = gold;
      c.fill();
      ['Square', 'Rectangle', 'Triangle'].forEach((t, i) => label(t, 213 + i * 379, 391));
      break;
    case 'Plant':
      rect(0, 330, 1200, 150, '#f6e6cc', 0);
      line(600, 340, 600, 62, mint, 15);
      for (const [x, y, a] of [
        [522, 125, 0.52],
        [677, 213, -0.52],
      ]) {
        c.beginPath();
        c.ellipse(x, y, 90, 39, a, 0, Math.PI * 2);
        c.fillStyle = mint;
        c.fill();
      }
      for (let i = -2; i <= 2; i++)
        line(600, 330, 600 + i * 58, 443 - Math.abs(i) * 16, '#975330', 8);
      line(483, 116, 312, 116);
      label('Leaf', 218, 115);
      line(607, 272, 768, 272);
      label('Stem', 866, 272);
      line(703, 400, 810, 400);
      label('Roots', 908, 400);
      break;
    case 'Water cycle':
      circle(152, 107, 62, gold);
      rect(0, 370, 1200, 110, blue, 0);
      for (const x of [525, 600, 685]) circle(x, 97, 66, sky);
      arrow(294, 339, 443, 155);
      arrow(758, 155, 900, 337);
      for (const x of [778, 808, 838]) line(x, 221, x - 23, 276, blue);
      label('Evaporation', 245, 234);
      label('Condensation', 600, 94, 30);
      label('Precipitation', 1008, 216, 28);
      label('Collection', 600, 422, 34, paper);
      break;
    case 'Colour wheel':
      ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet'].forEach((name, i) => {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        c.fillStyle = ['#d63745', '#f28c35', '#f5d439', '#32934f', '#255bb1', '#853e9f'][i];
        c.beginPath();
        c.moveTo(600, 240);
        c.arc(600, 240, 166, a - Math.PI / 6, a + Math.PI / 6);
        c.fill();
        label(name, 600 + 340 * Math.cos(a), 240 + 209 * Math.sin(a), 31);
      });
      break;
    case 'Story sequence':
    case 'Timeline':
      (kind === 'Timeline' ? ['Earlier', 'Then', 'Later'] : ['Beginning', 'Middle', 'End']).forEach(
        (name, i) => {
          const x = 215 + 385 * i;
          if (i) arrow(x - 221, 240, x - 170, 240);
          rect(x - 147, 87, 294, 304, sky);
          circle(x, 143, 37, blue);
          label(String(i + 1), x, 144, 34, paper);
          label(name, x, 225);
          line(x - 105, 297, x + 105, 297, blue, 3);
          line(x - 105, 346, x + 105, 346, blue, 3);
        },
      );
      break;
    default: {
      const words = terms
        .split(/[,\n]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 5);
      const outer = words.slice(1);
      if (outer.length === 2) {
        [0, 1].forEach((i) => {
          const x = 300 + 600 * i;
          arrow(600, 168, x, 290);
          rect(x - 250, 302, 500, 114, sky, 22);
          label(outer[i], x, 359, 36, navy, 455);
        });
        rect(335, 40, 530, 122, navy, 24);
        label(words[0], 600, 101, 42, paper, 476);
        break;
      }
      while (outer.length < 3) outer.push(['Example', 'Meaning', 'Connection'][outer.length]);
      outer.forEach((t, i) => {
        const x = i % 2 ? 969 : 231,
          y = i < 2 ? 110 : 370;
        line(600, 240, x, y, blue);
        rect(x - 187, y - 55, 374, 110, sky, 24);
        label(t, x, y, 38);
      });
      rect(417, 175, 366, 130, navy, 39);
      label(words[0] || 'Key idea', 600, 240, 38, 'white', 325);
    }
  }
  return canvas.toDataURL('image/png');
}

export async function lessonPhoto(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error('Choose a JPG, PNG or WebP up to 10 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    for (const limit of [1200, 900, 660, 480, 320]) {
      const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const c = canvas.getContext('2d')!;
      c.fillStyle = 'white';
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL('image/jpeg', 0.8);
      if (photo.length < 60000) return photo;
    }
    throw Error('Please choose a smaller picture.');
  } finally {
    bitmap.close();
  }
}
