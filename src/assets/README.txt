Mascots pack: 13 mascots, each with the same 17 pose names on a 512x512 transparent canvas (see mascots.json).
Usage:
  <script src="/mascots/mascot.js"></script>
  const m = createMascot(document.querySelector('#mascot'), '/mascots/camel/svg/');
  m.flash('cod');   // show briefly, then return to the resting pose
  m.set('payment'); // stay on a pose until changed
To switch mascot: call createMascot again with another folder (use the "path" values in mascots.json).
Each folder has svg/, png/ and demo.html (demo.html is self-contained, open it directly in a browser).
dress.js and dressup.html: dress-up system, Fennec only (head, face, neck, body, feet, colors).
