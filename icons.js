// Line icons, 24 by 24.
const paths = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  menu: 'M4 8h16M4 16h11', calendar: 'M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4',
  edit: 'M4 20l1-4L16.500 4.500l3 3L8 19zM14 7l3 3', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', eyeOff: 'M3 10c2 3 5 5 9 5s7-2 9-5M12 15v3.500M6.500 13.500L4.500 16.500M17.500 13.500l2 3',
  gauge: 'M4 18a9 9 0 1 1 16 0M12 15l4-5M12 15h.01',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20c.8-3.800 3.700-5.500 7.500-5.500s6.700 1.700 7.500 5.500', check: 'M5 12.500l4.500 4.500L19 7.500',
  plus: 'M12 5v14M5 12h14', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4 4',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.500 9h.01',
  rotate: 'M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5',
  food: 'M7 4v16M4 4v5a3 3 0 0 0 6 0V4M17 20v-7M17 13c-2 0-3-2-3-4.500S15.500 4 17 4z',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  motor: 'M6 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 16h6l3-6H8M13 6h2.500L18 16',
  car: 'M4 17v-5l2-5h12l2 5v5zM4 12h16M7 17v2M17 17v2M7.500 14.500h.01M16.500 14.500h.01',
  gas: 'M5 20V5h8v15M4 20h10M5 11h8M13 9l4 1.500V17a1.500 1.500 0 0 0 3 0V9l-3-3',
  tag: 'M4 4h8l8 8-8 8-8-8zM8.500 8.500h.01',
  people: 'M9 12a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 19.500c.6-3.300 3-5 6.500-5s5.900 1.700 6.500 5M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.500 14.900c2.200.6 3.600 2.200 4 4.600',
  chat: 'M4 5h16v11h-8l-4.500 4v-4H4zM8.500 10.500h.01M12 10.500h.01M15.500 10.500h.01', send: 'M12 19V5M6 11l6-6 6 6',
  phone: 'M7 3h10v18H7zM11 18h2', cash: 'M3 7h18v10H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 10v4M18 10v4', card: 'M3 6h18v12H3zM3 10h18M6 14.500h4', bank: 'M4 9l8-5 8 5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16',
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

const known = { food: 'food', bills: 'bills', gas: 'gas', motor: 'motor', car: 'car', gcash: 'phone', cash: 'cash', bpi: 'bank', salmon: 'phone', atome: 'phone' };
export const iconFor = (name, field) => icon(known[String(name).trim().toLowerCase()] || ({ payment: 'card', paidBy: 'person' }[field] || 'tag'));
