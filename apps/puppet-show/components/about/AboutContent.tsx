/**
 * What `/sobre` shows: what the app is and what it is for, what it does, the
 * extension course it comes from, who advised it and who built it, each person with a link to their GitHub
 * profile when they shared one.
 *
 * @module
 */

import type { IconType } from "react-icons";
import { FaGithub } from "react-icons/fa6";
import { MdApartment, MdEditCalendar, MdFlag, MdFavorite, MdShield, MdTv } from "react-icons/md";

/** A person of the project. */
type Person = { name: string; role: string; github: string | null };

/** Who advised the project. */
const ADVISORS: readonly Person[] = [
  { name: "João B. Rocha-Junior", role: "Professor orientador", github: "https://github.com/joaorochajr" },
];

/** Who built the project, in alphabetical order. */
const TEAM: readonly Person[] = [
  { name: "Alexandre Caribé", role: "Desenvolvedor", github: "https://github.com/AlexandreCaribe" },
  { name: "Bruno Gabriel", role: "Suporte", github: null },
  { name: "Daniel Santa Rosa", role: "Desenvolvedor", github: "https://github.com/DanielSRS" },
  { name: "Gabriel Ribeiro", role: "Desenvolvedor", github: "https://github.com/gbrelrb" },
];

/** One person: initial, name, role and the GitHub link. */
function PersonCard({ person }: { person: Person }) {
  return (
    <li className="glass flex items-center gap-4 rounded-[20px] px-4 py-3">
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-lg font-bold text-[color:var(--on-accent)]">
        {person.name.charAt(0)}
      </span>
      <div className="column min-w-0 flex-1">
        <span className="font-semibold">{person.name}</span>
        <span className="t3 text-sm">{person.role}</span>
      </div>
      {person.github !== null && (
        <a
          href={person.github}
          target="_blank"
          rel="noreferrer"
          aria-label={`GitHub de ${person.name}`}
          className="button focus-ring grid h-10 w-10 shrink-0 place-items-center rounded-full p-0"
        >
          <FaGithub aria-hidden size={20} />
        </a>
      )}
    </li>
  );
}

/** A titled list of people. */
function PeopleSection({ id, title, people }: { id: string; title: string; people: readonly Person[] }) {
  return (
    <section aria-labelledby={id} className="column gap-3">
      <h2 id={id} className="m-0 border-b border-[color:var(--line)] pb-2 text-xl font-semibold">{title}</h2>
      <ul className="m-0 column list-none gap-3 p-0">
        {people.map((person) => <PersonCard key={person.name} person={person} />)}
      </ul>
    </section>
  );
}

/** One thing the app does. */
type Feature = { icon: IconType; title: string; text: string };

/** What the app does, in the order a visitor meets it. */
const FEATURES: readonly Feature[] = [
  {
    icon: MdEditCalendar,
    title: "Quem participa publica",
    text: "Estudantes, professores e servidores divulgam seus próprios eventos, do jeito que eles são. Ninguém precisa pedir a um setor para anunciar a palestra, o sarau ou a oficina.",
  },
  {
    icon: MdFavorite,
    title: "A comunidade dá o destaque",
    text: "Cada voto num evento aumenta o tempo que ele passa nas telas. O que a comunidade quer ver ganha espaço, sem algoritmo escondido decidindo por ela.",
  },
  {
    icon: MdTv,
    title: "Totens pelo campus",
    text: "Os eventos do mural ganham as telas de totens espalhados pelo campus, sempre em dia. E quem cuida deles acompanha e gerencia cada um à distância, sem precisar ir até lá.",
  },
  {
    icon: MdApartment,
    title: "Uma casa para cada organização",
    text: "Departamentos, núcleos e instituições têm seu próprio espaço, com nome, logo, cores, pessoas, moderadores e totens. Cada organização cuida do que é seu, e o sistema cresce sem misturar uma com a outra.",
  },
  {
    icon: MdFlag,
    title: "Moderação feita por todos",
    text: "Quem usa também cuida: a própria comunidade aponta o que não deveria estar ali, e moderadores de cada organização ajudam a manter o espaço acolhedor.",
  },
  {
    icon: MdShield,
    title: "Inteligência artificial como guarda",
    text: "Um espaço aberto a todos precisa ser seguro para todos. A inteligência artificial trabalha junto com a comunidade e os moderadores para manter longe o que é impróprio, sem tirar de ninguém a liberdade de participar.",
  },
];

/** One feature: icon, title and text. */
function FeatureCard({ feature }: { feature: Feature }) {
  const Icon = feature.icon;
  return (
    <li className="glass column gap-3 rounded-[22px] p-5">
      <span aria-hidden className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[color:var(--accent-ink)]">
        <Icon size={24} />
      </span>
      <h3 className="m-0 text-lg font-semibold">{feature.title}</h3>
      <p className="t2 m-0 text-[15px] leading-relaxed">{feature.text}</p>
    </li>
  );
}

/** The about page's content. */
export function AboutContent() {
  return (
    <main className="mx-auto column w-full max-w-[920px] gap-12 px-4 py-12 sm:px-6">
      <header className="column gap-5">
        <p className="t3 m-0 text-sm font-semibold uppercase tracking-[.12em]">Sobre o projeto</p>
        <h1 className="m-0 font-display text-[clamp(34px,5.6vw,64px)] font-bold leading-[.98] tracking-[-.035em] text-balance">
          O campus inteiro num só mural, feito por quem vive nele.
        </h1>
        <p className="t2 m-0 max-w-[62ch] text-lg leading-relaxed">
          Toda semana acontece muita coisa na universidade: defesas, palestras, mostras, apresentações, feiras,
          encontros de grupos de pesquisa. Quase tudo se perde em cartazes rasgados, grupos de mensagem e
          e-mails que ninguém abre. O <strong>Vem aí</strong> nasceu para mudar isso.
        </p>
        <p className="t2 m-0 max-w-[62ch] text-lg leading-relaxed">
          É um mural de eventos aberto a toda a comunidade, na web e em totens espalhados pelo campus. Qualquer
          pessoa pode publicar o que está organizando, a comunidade decide o que merece destaque e ajuda a manter o
          espaço acolhedor, e a inteligência artificial ajuda a mantê-lo seguro para todos. Cada
          organização, de um departamento a uma instituição inteira, tem seu próprio espaço, suas pessoas e seus
          totens.
        </p>
      </header>

      <section aria-labelledby="sobre-funciona" className="column gap-5">
        <h2 id="sobre-funciona" className="m-0 border-b border-[color:var(--line)] pb-2 text-xl font-semibold">Como funciona</h2>
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2">
          {FEATURES.map((feature) => <FeatureCard key={feature.title} feature={feature} />)}
        </ul>
      </section>

      <section aria-labelledby="sobre-extensao" className="glass column gap-3 rounded-[26px] p-6">
        <h2 id="sobre-extensao" className="m-0 text-xl font-semibold">Um projeto de extensão</h2>
        <p className="t2 m-0 leading-relaxed">
          O Vem aí é um <strong>projeto de extensão</strong> da Universidade Estadual de Feira de Santana (UEFS),
          desenvolvido na disciplina <strong>EXA622 - Extensão I</strong>. A ideia da extensão é levar o que se
          aprende em sala para fora dela, e aqui isso vira uma ferramenta real, que aproxima a universidade da sua própria comunidade, dá voz a quem organiza e torna visível a vida que
          acontece no campus todos os dias.
        </p>
      </section>

      <PeopleSection id="sobre-orientacao" title="Orientação" people={ADVISORS} />
      <PeopleSection id="sobre-equipe" title="Equipe" people={TEAM} />

      <p className="t3 m-0 border-t border-[color:var(--line)] pt-6 text-center text-sm">
        Universidade Estadual de Feira de Santana
      </p>
    </main>
  );
}
