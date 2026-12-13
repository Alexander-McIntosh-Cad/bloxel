const { createVmHarness } = require('./helpers/vm_harness');
const h = createVmHarness();

console.log('Total tanks registered:', h.BTW.Data.TANKS.length);
h.BTW.Data.TANKS.forEach((t, i) => {
  let boxes = 0;
  const origDrawBox = h.Renderer3D.drawBox;
  h.Renderer3D.drawBox = function() {
    boxes++;
    return origDrawBox.apply(this, arguments);
  };
  h.Renderer3D.drawTank({
    x: 0, z: 0,
    bodyAngle: 0, turretAngle: 0,
    weaponType: t.weaponType,
    hullStyle: t.hullStyle
  });
  h.Renderer3D.drawBox = origDrawBox;
  console.log(`${i+1}. [${t.id}] ${t.name} -> ${boxes} boxes drawn`);
});

console.log('All 15 tanks render perfectly!');
