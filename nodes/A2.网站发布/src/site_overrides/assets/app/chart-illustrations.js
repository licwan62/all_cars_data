const roofs = {
  coupe: ['M46 47 Q64 28 81 24 L111 24 Q129 27 151 48', 'M56 45 L78 29 L100 29 L99 45 Z M104 29 L114 29 Q125 33 138 45 L104 45 Z'],
  sedan: ['M46 47 L68 27 Q74 23 85 23 L120 23 Q133 25 151 47', 'M54 45 L72 29 L94 29 L92 45 Z M98 29 L118 29 L137 45 L98 45 Z'],
  hatchback: ['M46 47 L68 26 Q73 22 84 22 L132 22 Q143 25 151 49', 'M54 45 L73 28 L93 28 L92 45 Z M97 28 L129 28 L140 45 L97 45 Z'],
  suv: ['M46 46 L61 19 Q64 15 76 15 H145 Q154 17 159 49', 'M52 43 L65 22 L91 22 L89 43 Z M96 22 H124 V43 H96 Z M129 22 H143 L150 43 H129 Z'],
};
for (const canvas of document.querySelectorAll('.vehicle-card canvas')) {
  const context = canvas.getContext('2d');
  context.scale(3, 3);
  context.strokeStyle = '#111827';
  context.lineJoin = context.lineCap = 'round';
  context.lineWidth = 1.8;
  const [roof, windows] = roofs[canvas.dataset.shape];
  context.stroke(new Path2D(roof));
  context.stroke(new Path2D(windows));
  context.stroke(new Path2D('M34 69 L13 68 L10 62 L13 54 Q18 50 46 47 Q94 49 151 47 L166 51 L174 58 L174 67 L157 70 M62 70 H129 M31 61 Q35 55 49 55 Q62 56 66 63 M126 62 Q130 55 143 55 Q156 55 161 62 M69 62 L97 62 L97 50 M156 51 L165 55 M13 55 L25 55 L21 59 L12 59'));
  for (const x of [48,143]) {
    for (const radius of [12,6]) {
      context.beginPath(); context.arc(x, 68, radius, 0, Math.PI * 2); context.stroke();
    }
  }
  context.lineWidth = 1;
  context.stroke(new Path2D('M79 53 H87 M111 53 H119 M66 66 H124'));
}
