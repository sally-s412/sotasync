import { Link } from 'react-router-dom';
import { Empty } from '../../components/ui/primitives';
import '../../components/ui/app.css';

export function NotFound({ standalone }: { standalone?: boolean }) {
  const body = (
    <Empty icon="file" title="Không tìm thấy trang" body="Đường dẫn không tồn tại hoặc đã được thay đổi."
      action={<div className="row" style={{ justifyContent: 'center' }}><Link className="btn primary" to={standalone ? '/demo' : '/app'}>{standalone ? 'Trải nghiệm demo' : 'Về trang chính'}</Link><Link className="btn secondary" to="/">Về trang giới thiệu</Link></div>} />
  );
  return standalone ? <div className="app-root" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--kk-canvas)' }}>{body}</div> : <div className="card">{body}</div>;
}
