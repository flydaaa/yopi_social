import {
  Activity,
  ArrowUpRight,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  MousePointerClick,
  Sparkles,
  Timer,
  Type,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import '../styles/nun.css';

const PERKS = [
  {
    icon: Type,
    title: 'a title and two lines',
    desc: 'say what you are playing, listening to or thinking about.',
  },
  {
    icon: ImageIcon,
    title: 'your own pictures',
    desc: 'upload png, jpg, gif or webp pictures up to 8 mb for your card.',
  },
  {
    icon: Timer,
    title: 'a timer',
    desc: 'choose what the running clock shows.',
  },
  {
    icon: MousePointerClick,
    title: 'up to two buttons',
    desc: 'add links people can press on your card.',
  },
] as const;

const STEPS = [
  {
    num: '01',
    title: 'sign in with discord',
    desc: 'discord opens its own login page, so nun never sees your password. it never asks for a token.',
  },
  {
    num: '02',
    title: 'build your card',
    desc: 'pick a title, two lines, pictures, a timer and up to two buttons. make up to five cards.',
  },
  {
    num: '03',
    title: 'turn it on',
    desc: 'your card shows on your profile on pc and phone. hide it while you are offline or flip it off any time.',
  },
] as const;

export function NunPortal() {
  const { nun } = siteConfig;

  return (
    <section id="nun" className="section nun-section" aria-labelledby="nun-heading">
      <div className="container">
        <div className="section-header-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <span className="section-eyebrow">
              <img
                src="/nun-icon.png"
                alt=""
                className="nun-eyebrow-icon"
                width={19}
                height={19}
                loading="lazy"
                decoding="async"
                aria-hidden="true"
              />
              nun.nl0.net · built by the /yopi people
            </span>
            <h2 id="nun-heading" className="section-title">
              make your own custom discord status
            </h2>
            <p className="section-subtitle">
              nun is a free site that builds a custom activity card for your discord profile: a
              title, two lines, pictures, a timer and up to two buttons. it's rich presence — the
              card games show on your profile — not the small custom status bubble. it works on pc
              and phone, with no download and no app to keep running.
            </p>
          </div>

          <div className="nun-header-pills">
            <span className="pill pill-yellow">
              <span className="status-dot status-dot-live" aria-hidden="true" />
              free for everyone
            </span>
            <span className="pill pill-neutral">works on pc + phone</span>
          </div>
        </div>

        <div className="nun-layout">
          <div className="nun-main">
            <div className="card nun-perks-card">
              <h3 className="nun-card-title">
                <Sparkles size={17} aria-hidden="true" />
                what you can put on your card
              </h3>

              <ul className="nun-perk-grid">
                {PERKS.map((perk) => {
                  const Icon = perk.icon;
                  return (
                    <li key={perk.title} className="nun-perk">
                      <span className="nun-perk-icon" aria-hidden="true">
                        <Icon size={17} />
                      </span>
                      <div>
                        <div className="nun-perk-title">{perk.title}</div>
                        <p className="nun-perk-desc">{perk.desc}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <p className="nun-perks-note">
                make up to five cards, drag them into your order, and choose playing, streaming,
                watching, listening or competing.
              </p>
            </div>

            <div className="nun-cta-row">
              <a
                href={nun.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-lg"
              >
                make your status on nun
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
              <a
                href={nun.statusUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-lg"
              >
                <Activity size={16} aria-hidden="true" />
                nun status
              </a>
            </div>

            <p className="nun-safety-line">
              <Lock size={14} aria-hidden="true" />
              <span>
                sign in on discord's own page: nun never sees your password and never asks for a
                token. you can turn your cards off or delete your data any time.
              </span>
            </p>
          </div>

          <figure className="nun-preview-figure">
            <div className="nun-preview" aria-hidden="true">
              <div className="nun-preview-panel">
                <div className="nun-preview-banner" />

                <div className="nun-preview-body">
                  <div className="nun-preview-avatar-wrap">
                    <img
                      src="/nun-icon.png"
                      alt=""
                      className="nun-preview-avatar"
                      width={72}
                      height={72}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="nun-preview-dot" />
                  </div>

                  <div className="nun-preview-user">
                    <span className="nun-preview-name">you</span>
                    <span className="nun-preview-handle">
                      your.name
                      <span className="nun-preview-handle-dot" />
                      online
                    </span>
                    <div className="nun-preview-tags">
                      <span>nun</span>
                      <span>rich presence</span>
                    </div>
                  </div>

                  <div className="nun-preview-card">
                    <div className="nun-preview-card-head">
                      <span className="nun-preview-playing">playing</span>
                      <span className="nun-preview-brand">
                        <img
                          src="/nun-icon.png"
                          alt=""
                          width={18}
                          height={18}
                          loading="lazy"
                          decoding="async"
                        />
                        nun
                      </span>
                    </div>

                    <div className="nun-preview-card-main">
                      <img
                        src="/nun-icon.png"
                        alt=""
                        className="nun-preview-thumb"
                        width={64}
                        height={64}
                        loading="lazy"
                        decoding="async"
                      />
                      <div className="nun-preview-text">
                        <span className="nun-preview-card-title">make your status yours</span>
                        <span className="nun-preview-card-line">
                          good chats · late nights · cozy people
                        </span>
                        <span className="nun-preview-card-line nun-preview-card-sub">
                          hover to see more
                        </span>
                        <span className="nun-preview-timer">
                          <Clock size={12} aria-hidden="true" />
                          1:10:30
                        </span>
                      </div>
                    </div>

                    <div className="nun-preview-buttons">
                      <span>open nun</span>
                      <span>join /yopi</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <figcaption className="nun-preview-caption">
              an example card on a discord profile. yours can say anything.
            </figcaption>
          </figure>
        </div>

        <ol className="nun-steps" aria-label="how nun works">
          {STEPS.map((step) => (
            <li key={step.num} className="card-subtle nun-step">
              <span className="nun-step-num" aria-hidden="true">
                {step.num}
              </span>
              <div>
                <h3 className="nun-step-title">{step.title}</h3>
                <p className="nun-step-desc">{step.desc}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="nun-fineprint">
          <p className="nun-fineprint-text">
            nun and the nun bot are run by the people behind the /yopi community. free for
            everyone — if someone tries to sell it to you,{' '}
            <a
              href={nun.reportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nun-inline-link"
            >
              report them
            </a>
            .
          </p>
          <div className="nun-fineprint-links">
            <a
              href={nun.howUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nun-text-link"
            >
              how nun works
              <ExternalLink size={12} aria-hidden="true" />
            </a>
            <a
              href={nun.faqUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nun-text-link"
            >
              help &amp; faq
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
