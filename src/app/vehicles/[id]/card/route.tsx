import { ImageResponse } from 'next/og';
import cars from '../../../../data/vehicles.json';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = cars.find((x) => x.id === id);
  if (!c) return new Response(null, { status: 404 });
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        padding: 72,
        background: '#102d25',
        color: '#f9fff9',
        fontSize: 40,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#a1fbc5' }}>
        <span>HYDERABAD</span>
        <span>{id}</span>
      </div>
      <div style={{ display: 'flex', marginTop: 128, color: '#a1fbc5', fontSize: 68 }}>
        {c.name.slice(0, 4)}
      </div>
      <div style={{ display: 'flex', fontSize: 92, letterSpacing: -4, lineHeight: 1.06 }}>
        {c.name.slice(5)}
      </div>
      <div style={{ display: 'flex', marginTop: 28, fontSize: 44 }}>{c.variant}</div>
      <div
        style={{
          display: 'flex',
          marginTop: 'auto',
          borderTop: '2px solid #649883',
          paddingTop: 38,
          justifyContent: 'space-between',
          textTransform: 'capitalize',
        }}
      >
        <span>{c.km.toLocaleString('en-IN')} km</span>
        <span>{c.fuel}</span>
        <span>{c.gear}</span>
      </div>
    </div>,
    { width: 1000, height: 1000 },
  );
}
