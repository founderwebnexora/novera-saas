import { notFound } from 'next/navigation';
import cars from '../../../data/vehicles.json';
export const metadata = { title: 'Hyderabad used cars', robots: { index: false, follow: false } };
export default async function Vehicle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const car = cars.find((x) => x.id === id);
  if (!car) notFound();
  return (
    <main
      style={{
        minHeight: '100svh',
        background: '#eff5f2',
        color: '#13241d',
        padding: 'clamp(16px,7vw,110px)',
        fontFamily: 'Inter Variable, sans-serif',
      }}
    >
      <article
        style={{
          maxWidth: 680,
          margin: 'auto',
          background: 'white',
          padding: 'clamp(20px,5vw,56px)',
          borderRadius: 22,
        }}
      >
        <header style={{ display: 'flex', justifyContent: 'space-between', color: '#166143' }}>
          <b>Hyderabad • Pre-owned</b>
          <span>{id}</span>
        </header>
        <h1
          style={{
            fontSize: 'clamp(32px,6vw,62px)',
            lineHeight: 1.03,
            letterSpacing: '-.04em',
            margin: '48px 0 12px',
          }}
        >
          {car.name}
        </h1>
        <p>{car.variant}</p>
        <h2 style={{ fontSize: 30, margin: '24px 0' }}>₹{car.price.toLocaleString('en-IN')}</h2>
        {[
          ['Odometer', car.km.toLocaleString('en-IN') + ' km'],
          ['Fuel', car.fuel],
          ['Transmission', car.gear],
        ].map(([k, v]) => (
          <div
            key={k}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              textTransform: 'capitalize',
              padding: '16px 0',
              borderTop: '1px solid #dce6e1',
            }}
          >
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
        <p style={{ marginTop: 32, lineHeight: 1.65, fontSize: 14 }}>
          Indicative price from a{' '}
          <a
            style={{ textDecoration: 'underline' }}
            href="https://www.spinny.com/used-cars-over-1-lakh-rs-under-7-lakh-rs-in-hyderabad/s/"
          >
            Spinny Hyderabad listing
          </a>
          . Confirm current availability, price and condition with the seller before making any commitment.
        </p>
      </article>
    </main>
  );
}
