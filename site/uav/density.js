// Points per blade: one number for all eight blades, chosen by the user.
// 3 is the value of the published dataset and the default. Nothing changes it by itself,
// so two flight paths can be compared with the same scatterer model.
window.dtBladeDensity = function (select, status) {
  const max = 20;
  let previous = null;
  const options = Array.from({length: max}, (_, i) =>
    new Option(i === 2 ? '3 (dataset)' : String(i + 1), String(i + 1), i === 2, i === 2));
  select.replaceChildren(...options);
  select.value = '3';
  function reset() {
    previous = null;
    select.value = '3';
  }
  function sync(isolated) {
    if (isolated) {
      if (previous === null) previous = select.value;
      select.value = '1';
    } else if (previous !== null) { select.value = previous; previous = null; }
    select.disabled = isolated;
    options[0].textContent = isolated ? '1 tip' : '1';
    const value = select.value;
    if (!options.some(o => o.value === value)) throw Error('Invalid points per blade');
    const message = isolated ? 'Isolated blade · 1 tip only'
      : value + ' per blade · ' + (1 + 8 * Number(value)) + ' scattering points' + (value === '3' ? ' · as in the dataset' : '');
    if (status.textContent !== message) status.textContent = message;
    return value;
  }
  return {sync, reset};
};
