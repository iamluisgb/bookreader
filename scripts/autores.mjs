// Nombres de autor de las fuentes libres: quita la basura de las fichas («BCE- BCE Aristotle»,
// «Charles [Editor] Dickens») y junta las formas de un mismo autor en varios idiomas.
export const plano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function limpiaAutor(crudo) {
  let s = String(crudo || '').replace(/\[[^\]]*\]/g, ' ').replace(/[\u200b\t\r\n]/g, ' ');
  // «W. T. (William Thomas) Horton»: se enseña con iniciales y el nombre desplegado sirve para buscar.
  const largo = s.match(/\(([^)]*)\)/)?.[1]?.trim() || ''; s = s.replace(/\([^)]*\)/g, ' ').replace(/\bactive\b(\s+approximately)?(\s+\d+\w\w century)?(\s+B\.C\.)?/g, ' ');
  // Restos de fechas: «BCE-?», «44», «18?», «?-», «-».
  let w = s.split(/\s+/).filter((x) => x && !/^(?=.)[\d?]*(BCE|CE)?[-–]*[\d?]*(BCE|CE)?$/.test(x));
  const saca = (re) => { const i = w.findIndex((x) => re.test(x)); return i > 0 && i < w.length - 1 ? w.splice(i, 1)[0] : ''; };
  const trato = saca(/^(Mrs|Sir|Lady|Mme|Madame|Miss)\.?$/), jr = saca(/^(Jr|Sr)\.?$/);
  w = w.filter((x, i) => !(i > 0 && i < w.length - 1 && /^(graf|grof|baron|Freiherr|gróf|báró)$/.test(x)));
  if (trato) w.unshift(trato); if (jr) w.push(jr);
  // «Walter Runciman Baron Runciman» y «of Norwich Julian».
  const nombre = w.join(' ').replace(/\s+,/g, ',').trim().replace(/^(.+?) Baron (\S+).*$/, (t, a, b) => (a.includes(b) ? a : t))
    .replace(/^((?:of|da|de|von|van|du)\s+[A-ZÀ-Þ]\S{2,}|d['’]\s?\S+|the (?:Elder|Younger))\s+(\S.*)$/u, '$2 $1');
  return { nombre, largo: /[a-z]/i.test(largo) && !/^(padre|hijo)$/i.test(largo) ? largo : '' };
}

// Primero el nombre que se enseña; después, cómo lo escriben las otras fichas o cómo lo busca la gente.
export const GRUPOS = `
Aristóteles|Aristotle|Aristoteles
Platón|Plato|Platon
Jenofonte|Xenophon
Homero|Homer
Cicerón|Marcus Tullius Cicero|Marco Tulio Cicerón|Cicero
Virgilio|Virgil|Vergil
Sófocles|Sophocles
Eurípides|Euripides
Esquilo|Aeschylus
Esopo|Aesop
Ovidio|Ovid
Horacio|Horace
Séneca|Lucius Annaeus Seneca|Seneca|Lucio Anneo Séneca
Aristófanes|Aristophanes
Tucídides|Thucydides
Heródoto|Herodotus|Herodoto
Hesíodo|Hesiod|Hesiodo
Plutarco|Plutarch
Luciano de Samósata|of Samosata Lucian|Lucian of Samosata|Lucian
Julio César|Julius Caesar|Gaius Julius Caesar|Cayo Julio César
Cornelio Tácito|Cornelius Tacitus|Tacitus|Tácito
Tito Livio|Livy|Titus Livius
Lucrecio|Titus Lucretius Carus|Lucretius
Marco Aurelio|Emperor of Rome Marcus Aurelius|Marcus Aurelius|Marcus Aurelius Emperor of Rome
Epicteto|Epictetus
Diógenes Laercio|Diogenes Laertius
Suetonio|Suetonius
Juvenal|Juvenalis
Plauto|Titus Maccius Plautus|Plautus
Terencio|Terence
Apuleyo|Apuleius
Petronio|Petronius Arbiter|Petronius
Píndaro|Pindar
Safo|Sappho
Euclides|Euclid
Salustio|Sallust
Flavio Josefo|Flavius Josephus|Josephus
Leonardo da Vinci|Leonardo de Vinci
Plinio el Viejo|Pliny the Elder
Plinio el Joven|Pliny the Younger
Cristina de Pizán|Christine de Pisan
Agustín de Hipona|Bishop of Hippo Augustine Saint|Saint Augustine|Augustine of Hippo|San Agustín|Saint Augustine of Hippo
Tomás de Aquino|Aquinas Saint Thomas|Saint Thomas Aquinas|Santo Tomás de Aquino|Saint Aquinas Thomas
Tomás Moro|Thomas More|Saint Thomas More|Sir Thomas More|Thomas Saint More
Tomás de Kempis|à Kempis Thomas|Thomas à Kempis|Thomas a Kempis
Erasmo de Róterdam|Desiderius Erasmus|Erasmus
Confucio|Confucius
Lao-Tse|Laozi|Lao Tzu|Lao Tse
Sun Tzu|active 6th century B.C. Sunzi|Sunzi|Sun Tzu
Dante Alighieri|Dante
Petrarca|Francesco Petrarca|Petrarch
Giovanni Boccaccio|Boccaccio
Nicolás Maquiavelo|Niccolò Machiavelli|Machiavelli
Miguel de Cervantes|Miguel de Cervantes Saavedra|Cervantes
Lope de Vega|Félix Lope de Vega
Francisco de Quevedo|Francisco De Quevedo
Sor Juana Inés de la Cruz|Sor Juana Inés De La Cruz
Santa Teresa de Jesús|of Avila Teresa Saint|Saint Teresa of Avila|Teresa de Jesús|Saint Teresa
San Juan de la Cruz|John of the Cross
Emilia Pardo Bazán|Emilia condesa de Pardo Bazán
Leopoldo Alas «Clarín»|Leopoldo Alas|Leopoldo Alas Clarín|Clarín
Santiago Ramón y Cajal|Ramón y Cajal
Benito Pérez Galdós|Galdós
León Tolstói|Leo Tolstoy|Lev Tolstoi|Lyof Tolstoi|Leo Tolstoi|Tolstoi|Tolstoy
Fiódor Dostoyevski|Fyodor Dostoyevsky|Dostoievski|Dostoevsky|Dostoievsky
Antón Chéjov|Anton Pavlovich Chekhov|Anton Chekhov|Chejov
Iván Turguénev|Ivan Sergeevich Turgenev|Turgenev
Nikolái Gógol|Nikolai Vasilevich Gogol|Gogol
Aleksandr Pushkin|Aleksandr Sergeevich Pushkin|Alexander Pushkin|Alejandro Pushkin
Máximo Gorki|Maksim Gorky|Maxim Gorky|Gorki
Leonid Andréiev|Leonid Nikolaevich Andreyev|Leonid Andreyev
Mijaíl Bakunin|Mikhail Aleksandrovich Bakunin|Bakunin
Piotr Kropotkin|kniaz Petr Alekseevich Kropotkin|Petr Alekseevich kniaz Kropotkin|Peter Kropotkin|Kropotkin
Mijaíl Lérmontov|Mikhail Iurevich Lermontov|Lermontov
Julio Verne|Jules Verne
Alejandro Dumas|Alexandre Dumas|Alejandro Dumas padre|Alejandro Dumas (Padre)
Alejandro Dumas (hijo)|Alexandre Dumas fils|Alexandre fils Dumas
Victor Hugo|Víctor Hugo
Honoré de Balzac|Honoré De Balzac
Molière|Moliere
Montaigne|Michel de Montaigne
Montesquieu|Charles de Secondat baron de Montesquieu
René Descartes|Descartes
Blaise Pascal|Pascal
Hermanos Grimm|Jacob Grimm|Wilhelm Grimm|Jacob Grimm, Wilhelm Grimm|Brothers Grimm
Hans Christian Andersen|H. C. Andersen
Karl Marx|Carlos Marx
Friedrich Nietzsche|Friedrich Wilhelm Nietzsche|Federico Nietzsche
Immanuel Kant|Emmanuel Kant
Lucy Maud Montgomery|L. M. Montgomery
Elizabeth Gaskell|Elisabeth Gaskell|Elizabeth Cleghorn Gaskell
Francis Scott Fitzgerald|F. Scott Fitzgerald
Khalil Gibran|Kahlil Gibran
Lord Byron|George Gordon Byron|Baron George Gordon Byron Byron|George Gordon Byron Baron Byron
Frank Richard Stockton|Frank R. Stockton
Margaret Oliphant|Mrs. Oliphant
George Bernard Shaw|Bernard Shaw
Ernst Theodor Amadeus Hoffmann|E. T. A. Hoffmann
Luís de Camões|Luís Vaz de Camões|Luis de Camoens
Eça de Queirós|Eça de Queiroz|José Maria Eça de Queirós
Charles Darwin|Carlos Darwin
Voltaire|François-Marie Arouet
Marqués de Sade|marquis de Sade
Benito Jerónimo Feijoo|Feijoo
Selma Lagerlöf|Selma Ottilia Lovisa Lagerlöf
Giacomo Casanova|Casanova
Baruch Spinoza|Benedictus de Spinoza|Spinoza
Cristóbal Colón|Christopher Columbus
Fernando Pessoa|Pessoa
Søren Kierkegaard|Soren Kierkegaard
Varios autores|Various|Varios
Anónimo|Anonymous|Unknown|Desconocido
`.trim().split('\n').map((l) => l.split('|'));

const CANON = new Map();
for (const g of GRUPOS) for (const n of g) CANON.set(plano(n), g);
// Devuelve el nombre que se enseña y, aparte, las otras formas por las que también se le busca.
export function autor(crudo) {
  const { nombre, largo } = limpiaAutor(crudo), g = CANON.get(plano(crudo)) || CANON.get(plano(nombre));
  const [ap, no, mas] = nombre.split(', ');
  const visto = g ? g[0] : nombre, tiene = new Set(plano(visto).split(' ')), otras = new Set();
  for (const f of [...(g ? g.slice(1) : []), largo]) for (const w of plano(f).split(' ')) if (w.length > 1 && !tiene.has(w)) otras.add(w);
  return { n: visto, otras: [...otras].join(' '), coma: !g && no && !mas ? [ap, no] : null };
}
