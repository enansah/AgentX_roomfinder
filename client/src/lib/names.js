// "Emmanuel Kofi Ansah" -> "Emmanuel K. A."; one name stays as it is; "Owusu-Ansah" is one initial (for the name beside your own photo)
export const shortName = (name) => {
  const [first, ...rest] = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return [first || '', ...rest.map((w) => w[0].toUpperCase() + '.')].join(' ');
};
