// Schools with their own page for searches like "hostels near KNUST" (/hostels/near/knust).
// campus: the school's name on hostels; name: the heading; full: its long or short name, if people search it too.
// The server has the same list in server/src/lib/nearSchools.js: change both together (tests/seo.test.js checks).
export const NEAR = [
  { slug: 'knust', campus: 'KNUST, Kumasi', name: 'KNUST, Kumasi', full: 'Kwame Nkrumah University of Science and Technology' },
  { slug: 'ucc', campus: 'UCC, Cape Coast', name: 'UCC, Cape Coast', full: 'University of Cape Coast' },
  { slug: 'legon', campus: 'University of Ghana, Legon', name: 'Legon (University of Ghana)', full: '' },
  { slug: 'kumasi-technical-university', campus: 'Kumasi Technical University', name: 'Kumasi Technical University', full: 'Kumasi Technical University (KsTU)' },
  { slug: 'upsa', campus: 'UPSA, Accra', name: 'UPSA, Accra', full: 'University of Professional Studies' },
  { slug: 'uew', campus: 'UEW, Winneba', name: 'UEW, Winneba', full: 'University of Education, Winneba' },
  { slug: 'umat', campus: 'UMaT, Tarkwa', name: 'UMaT, Tarkwa', full: 'University of Mines and Technology' },
  { slug: 'aamusted', campus: 'AAMUSTED, Kumasi', name: 'AAMUSTED, Kumasi', full: 'Akenten Appiah-Menka University' },
  { slug: 'methodist-university', campus: 'Methodist University, Accra', name: 'Methodist University, Accra', full: '' },
  { slug: 'unimac', campus: 'UniMAC, Accra', name: 'UniMAC, Accra', full: 'University of Media, Arts and Communication' },
  { slug: 'accra-technical-university', campus: 'Accra Technical University', name: 'Accra Technical University', full: 'Accra Technical University (ATU)' },
  { slug: 'uhas', campus: 'UHAS, Ho', name: 'UHAS, Ho', full: 'University of Health and Allied Sciences' },
];

// some places on the open map are only called "Hostel": the pages leave them out of the names (the map still shows them)
export const named = (name) => !/^\s*(the )?hostels?\s*$/i.test(name);
