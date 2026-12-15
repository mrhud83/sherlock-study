import './sapphire-case.css';

const storageKey = 'sherlock-study:blue-hen:1';
const evidence = {
  box: ['The torn counterfoil', 'The three irregular cuts match hamper XVII. Its brass tag bears a barred feather.'],
  chemistry: ['The carrier’s ink', 'The dispatch slip and the Swan both separate into a narrow amber band above a wide violet band. The hamper went to the Swan.'],
  chair: ['Watson’s anatomical note', 'The pouch at the base of a bird’s throat is its crop. Something swallowed in the yard could still be there.'],
};
export const caseThoughts = [
  { name: 'the crop', words: ['throat', 'pouch', 'swallow'] },
  { name: 'the consignment', words: ['hamper', 'carrier', 'cart'] },
  { name: 'the jewel', words: ['sapphire', 'facet', 'setting'] },
];
const buttons = { box: 'Fit the torn tag', chemistry: 'Compare the dispatch ink', desk: 'Open the casebook' };
const carriers = ['Crown', 'Swan', 'Bell'];
const bands = ['a wide violet band above a narrow amber band', 'a narrow amber band above a wide violet band', 'two narrow violet bands'];
const ending = 'Watson returns with his coat buttoned over a very cross goose. From its crop the veterinary surgeon has recovered a blue stone with a chipped facet. It fits the Countess’s empty setting. Confronted with the stone and the yard boy, the steward admits the theft. Ellen walks home with her sister.';

export function createSapphireCase(travel) {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch { /* private browsing */ }
  const notes = new Set(Object.keys(evidence).filter(k => saved?.notes?.includes?.(k)));
  let closed = saved?.closed === true && notes.size === 3;
  const persist = () => {
    try { localStorage.setItem(storageKey, JSON.stringify({ notes: [...notes], closed })); } catch { /* session still works */ }
  };
  const tab = document.createElement('button');
  tab.type = 'button'; tab.id = 'case-tab'; tab.textContent = 'Watson’s casebook';
  const page = document.createElement('dialog');
  page.id = 'case-page'; page.setAttribute('aria-labelledby', 'case-heading');
  page.innerHTML = '<form method="dialog"><button aria-label="Close casebook">×</button></form><p class="case-date">Baker Street · 27 December</p><h2 id="case-heading"></h2><div class="case-leaf"></div>';
  document.body.append(tab, page);
  const leaf = page.querySelector('.case-leaf');
  let station = 'entry';
  function element(tag, text, parent = leaf) {
    const el = document.createElement(tag); el.textContent = text; parent.append(el); return el;
  }
  function button(label, action) {
    const el = element('button', label); el.type = 'button'; el.onclick = action; return el;
  }
  function title(text) { page.querySelector('h2').textContent = text; leaf.replaceChildren(); page.scrollTop = 0; }
  function visit(slug) { page.close(); travel(slug); }
  function record(key) { notes.add(key); persist(); }
  function note(key) {
    title(evidence[key][0]); element('p', evidence[key][1]); button('Read the casebook', journal);
  }
  function message() { const p = element('p', ''); p.setAttribute('role','status'); return p; }

  function box() {
    if (notes.has('box')) return note('box');
    title('The torn counterfoil');
    element('p', 'The yard boy kept half the ticket from the steward’s hamper. Three numbered tags remain in the carrier’s box. Fit the torn edges together.');
    const cuts = [10, 4, 13, 7, 3, 11, 6];
    function half(values, lower) {
      const points = values.map((v,i) => (8 + i * 21) + ',' + (lower ? v : v + 15)).join(' ');
      return '<svg aria-hidden="true" viewBox="0 0 142 32"><polygon points="' + (lower ? '8,30 134,30 ' : '8,1 134,1 ') + points.split(' ').reverse().join(' ') + '" /></svg>';
    }
    const remnant = element('div', 'Boy’s half · deep, shallow, deepest', leaf);
    remnant.className = 'case-tag'; remnant.insertAdjacentHTML('beforeend',half(cuts,false));
    const clue = message();
    for (const [id, pattern] of [['XIV',[10,13,4,7,3,11,6]],['XVII',cuts],['XXI',[4,10,13,3,7,6,11]]]) {
      const b = button('Hamper ' + id, () => {
        if (id === 'XVII') { record('box'); note('box'); }
        else clue.textContent = 'Held against the light, the paper overlaps. Compare the first three cuts from the left.';
      });
      b.className = 'case-tag'; b.insertAdjacentHTML('beforeend', half(pattern,true));
      b.setAttribute('aria-label', 'Hamper ' + id + ', tear depths ' + pattern.slice(0,3).join(', '));
    }
    remnant.setAttribute('aria-label','Boy’s half, tear depths 10, 4, 13');
  }
  function chemistry() {
    if (notes.has('chemistry')) return note('chemistry');
    title('The washed-out address');
    element('p', 'Rain has erased the destination on the dispatch slip. One dot of the receiving inn’s stamp survives. Watson brought stamped receipts from the three inns on the route.');
    const tested = new Set();
    const bench = message();
    for (const [i, label] of ['Dispatch slip', ...carriers].entries()) {
      button('Wick ink from ' + label, () => {
        tested.add(i); bench.textContent = '';
        for (const j of tested) {
          const row = element('span', (j ? carriers[j-1] : 'Dispatch slip') + ' — ' + bands[j ? j-1 : 1], bench);
          row.className = 'case-strip';
          row.dataset.ink = String(j ? j - 1 : 1);
        }
      });
    }
    element('h3','Enter the matching inn');
    const reply = message();
    carriers.forEach((name,i) => button(name, () => {
      if (!tested.has(0) || !tested.has(i+1)) reply.textContent = 'Run the slip and that inn’s receipt side by side first.';
      else if (name !== 'Swan') reply.textContent = 'The order or width of the bands differs. Compare both strips again.';
      else { record('chemistry'); note('chemistry'); }
    }));
  }
  function journal() {
    title('The Blue Hen');
    if (closed) { element('h3','Case closed'); element('p',ending); return; }
    element('p','“They took my sister away in her apron, Mr Holmes. She never even saw the jewel.”');
    element('p','A Countess’s sapphire vanished during supper. Ellen, the kitchen maid, is in custody. In the yard a boy saw the steward prise open a goose’s bill, push something inside and put the bird in a carrier’s hamper. The last cart has gone. Find the stone before the bird reaches a carving table.');
    for (const [key,[heading,body]] of Object.entries(evidence)) {
      if (notes.has(key)) { element('h3',heading); element('p',body); }
      else button({box:'Inspect the carrier’s box',chemistry:'Test the dispatch slip',chair:'Reconstruct the yard boy’s account'}[key], () => visit(key));
    }
    if (notes.size === 3) {
      if (station === 'desk') telegram();
      else button('Write the telegram at the desk', () => visit('desk'));
    }
  }
  function telegram() {
    element('h3','Wire Watson');
    const fields = [
      ['Intercept at', carriers, 'Swan'],
      ['Open hamper', ['XIV','XVII','XXI'], 'XVII'],
      ['Ask the vet to examine', ['the bird’s crop','the hamper lining','the bird’s wing'], 'the bird’s crop'],
    ];
    const selects = fields.map(([label, options]) => {
      const wrap = element('label',label); const select = element('select','',wrap);
      element('option','Choose…',select).value = '';
      options.forEach(option => element('option',option,select)); return select;
    });
    const reply = message();
    button('Send telegram', () => {
      const mismatch = fields.findIndex((f,i) => selects[i].value !== f[2]);
      if (mismatch >= 0) { reply.textContent = ['Check the carrier’s ink before addressing the wire.','Compare the number on the torn counterfoil.','Consult Watson’s anatomical note.'][mismatch]; return; }
      closed = true; persist(); journal();
    });
  }
  function open(slug) {
    if (!page.open) page.showModal();
    if (!closed && slug === 'box') box();
    else if (!closed && slug === 'chemistry') chemistry();
    else journal();
  }
  tab.onclick = () => open(station);
  page.addEventListener('keydown', event => event.stopPropagation());
  return {
    depart() { tab.hidden = false; station = ''; tab.textContent = 'Watson’s casebook'; if (page.open) page.close(); },
    arrive(slug) { tab.hidden = slug === 'chair'; station = slug; tab.textContent = closed ? 'Case closed' : buttons[slug] || 'Watson’s casebook'; if (buttons[slug]) open(slug); },
    connect(name) { if (name === 'the crop') record('chair'); },
  };
}
