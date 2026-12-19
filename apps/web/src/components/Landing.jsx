import {
  ArrowRight,
  Images,
  Layers,
  MonitorSmartphone,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { asset } from '../lib/platform.js';
import { Spinner } from './controls.jsx';

const FEATURES = [
  {
    icon: Wand2,
    title: '一键智能调色',
    desc: '自动判断曝光、白平衡和反差，偏色、发灰、逆光欠曝都能先救回来，而且保留现场氛围。',
  },
  {
    icon: Layers,
    title: '60 款风格配方',
    desc: '日常、人像、质感、胶片、电影、风景、美食、梦幻、千禧、油画、黑白全覆盖，每张缩略图都用你的照片实时渲染。',
  },
  {
    icon: Images,
    title: '参考图取色',
    desc: '上传一张喜欢的照片，提取它的明暗影调、冷暖与色彩分布，一键迁移到你的照片上，强度随心调。',
  },
  {
    icon: ShieldCheck,
    title: '本地处理 · 免费无会员',
    desc: '所有计算都在你的设备上完成，不上传、不登录、不收费。导出的照片不含水印。',
  },
];

export default function Landing({ samples, onPickPhoto, onPickSample, loadingSampleId }) {
  return (
    <main className="landing">
      <div className="landing-glow landing-glow-a" aria-hidden="true" />
      <div className="landing-glow landing-glow-b" aria-hidden="true" />

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            本地智能调色 · 免费无会员
          </div>
          <h1>
            好照片的颜色，
            <br />
            <span className="hero-accent">不该被会员拦住。</span>
          </h1>
          <p className="hero-sub">
            LumiTone 拾光调色是一款完全在本地运行的照片调色工具：一键智能校色、60 款即点即用的风格配方，还能上传一张参考图，把它的色调迁移到你的照片里。
          </p>
          <div className="hero-cta">
            <button type="button" className="btn btn-primary btn-lg" onClick={onPickPhoto} data-testid="landing-pick">
              <Upload size={18} aria-hidden="true" />
              选择照片
            </button>
            <a className="btn btn-outline btn-lg" href="#samples">
              <Sparkles size={17} aria-hidden="true" />
              用示例照片试试
            </a>
          </div>
          <div className="hero-facts">
            <span><ShieldCheck size={15} aria-hidden="true" /> 照片只在本机处理</span>
            <span><MonitorSmartphone size={15} aria-hidden="true" /> Windows / Android</span>
            <span><Images size={15} aria-hidden="true" /> JPG · PNG · WebP</span>
          </div>
        </div>

        <div className="hero-visual" aria-label="调色效果示意">
          <div className="hero-card hero-card-tr">
            <img src={asset('hero/mountain-glacier.jpg')} alt="高原湖泊 · 冰川蓝" draggable="false" />
            <span className="hero-mini-tag">冰川蓝</span>
          </div>

          <div className="hero-card hero-card-main">
            <img className="hero-main-after" src={asset('hero/portrait-cream.jpg')} alt="傍晚街头 · 奶油人像" draggable="false" />
            <div className="hero-main-before">
              <img src={asset('hero/portrait-orig.jpg')} alt="" draggable="false" />
            </div>
            <span className="hero-main-divider" aria-hidden="true" />
            <span className="hero-chip hero-chip-left">原图</span>
            <span className="hero-chip hero-chip-right"><Sparkles size={12} aria-hidden="true" /> 奶油人像</span>
          </div>

          <div className="hero-card hero-card-br">
            <img src={asset('hero/night-neon.jpg')} alt="雨夜小巷 · 霓虹夜行" draggable="false" />
            <span className="hero-mini-tag">霓虹夜行</span>
          </div>

          <div className="hero-float">
            <span className="hero-float-icon"><Images size={14} aria-hidden="true" /></span>
            <div>
              <strong>参考图取色</strong>
              <div className="hero-palette" aria-hidden="true">
                <i style={{ background: '#63493b' }} />
                <i style={{ background: '#8d6142' }} />
                <i style={{ background: '#c08d51' }} />
                <i style={{ background: '#eece92' }} />
                <i style={{ background: '#332017' }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="samples-section" id="samples">
        <div className="section-head">
          <div>
            <span className="section-kicker">SAMPLE GALLERY</span>
            <h2>没有照片？先用样张感受一下</h2>
          </div>
          <p>点击任意一张，立即进入编辑器并套用对应风格</p>
        </div>
        <div className="sample-grid">
          {samples.map((sample) => (
            <button
              type="button"
              key={sample.id}
              className="sample-card"
              onClick={() => onPickSample(sample)}
              disabled={Boolean(loadingSampleId)}
              data-testid={`sample-${sample.id}`}
            >
              <div className="sample-cover">
                <img src={asset(sample.cover)} alt={`${sample.name} · ${sample.styleName}`} draggable="false" />
                <span className="sample-style">{sample.styleName}</span>
                {loadingSampleId === sample.id && (
                  <span className="sample-loading"><Spinner size={20} /> 载入中</span>
                )}
              </div>
              <div className="sample-info">
                <div>
                  <strong>{sample.name}</strong>
                  <span>{sample.desc}</span>
                </div>
                <ArrowRight size={17} aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="feature-grid">
        {FEATURES.map(({ icon: Icon, title, desc }) => (
          <div className="feature-card" key={title}>
            <span className="feature-icon"><Icon size={20} aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{desc}</p>
          </div>
        ))}
      </section>

      <footer className="landing-footer">
        <span>LumiTone 拾光调色 · v1.1.0</span>
        <span className="footer-sep">·</span>
        <span>不登录 · 不联网 · 无水印</span>
        <span className="footer-sep">·</span>
        <a href="https://github.com/SimpleStar666/lumitone" target="_blank" rel="noreferrer">GitHub 开源仓库</a>
      </footer>
    </main>
  );
}