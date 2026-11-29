import React from 'react';
import { interpolate, spring } from 'remotion';
import type { Scene } from './types';

const BRAND = '#00b37e';

// A stylised JoinTrip app screen. It shows the product idea (book one seat,
// drivers bid, pick the best price) without needing real screenshots.
export const PhoneOverlay: React.FC<{ phone: NonNullable<Scene['phone']>; t: number; fps: number; font: string }> = ({ phone, t, fps, font }) => {
  const enter = spring({ frame: t * fps, fps, config: { damping: 14 } });
  const y = interpolate(enter, [0, 1], [900, 0]);
  const bids = phone.bids?.length
    ? phone.bids
    : [
        { driver: 'Nimal', price: 'Rs. 18,500', vehicle: 'KDH Van' },
        { driver: 'Sunil', price: 'Rs. 16,900', vehicle: 'KDH Van' },
        { driver: 'Ruwan', price: 'Rs. 15,750', vehicle: 'Toyota HiAce' },
      ];
  const cheapest = bids.reduce((best, b, i) => (parseInt(b.price.replace(/\D/g, '')) < parseInt(bids[best].price.replace(/\D/g, '')) ? i : best), 0);

  const row = (children: React.ReactNode, i: number, highlight = false) => {
    const a = spring({ frame: (t - 0.6 - i * 0.45) * fps, fps, config: { damping: 12 } });
    return (
      <div
        key={i}
        style={{
          opacity: a,
          transform: `translateX(${(1 - a) * 200}px)`,
          background: highlight ? '#e6fff5' : '#f5f6f8',
          border: highlight ? `4px solid ${BRAND}` : '4px solid transparent',
          borderRadius: 26,
          padding: '22px 26px',
          marginBottom: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 36,
        }}
      >
        {children}
      </div>
    );
  };

  let body: React.ReactNode;
  if (phone.screen === 'driver_bids') {
    body = (
      <>
        <div style={{ fontFamily: font, fontSize: 40, fontWeight: 700, marginBottom: 24 }}>Drivers ලගෙන් offers 🚐</div>
        {bids.map((b, i) =>
          row(
            <>
              <div>
                <div style={{ fontWeight: 800 }}>{b.driver}</div>
                <div style={{ fontSize: 28, color: '#666' }}>{b.vehicle ?? 'Van'}</div>
              </div>
              <div style={{ fontWeight: 900, color: i === cheapest ? BRAND : '#222' }}>{b.price}</div>
            </>,
            i,
            i === cheapest && t > 0.6 + bids.length * 0.45,
          ),
        )}
      </>
    );
  } else if (phone.screen === 'trip_list') {
    const trips = [
      { to: phone.to ?? 'Ella', seats: 3, price: 'Rs. 6,500' },
      { to: 'Mirissa', seats: 5, price: 'Rs. 5,200' },
      { to: 'Knuckles', seats: 2, price: 'Rs. 7,900' },
    ];
    body = (
      <>
        <div style={{ fontFamily: font, fontSize: 40, fontWeight: 700, marginBottom: 24 }}>ලඟදීම යන trips 🗺️</div>
        {trips.map((tr, i) =>
          row(
            <>
              <div>
                <div style={{ fontWeight: 800 }}>{tr.to}</div>
                <div style={{ fontFamily: font, fontSize: 28, color: '#666' }}>seats {tr.seats}ක් ඉතුරුයි</div>
              </div>
              <div style={{ fontWeight: 900, color: BRAND }}>{tr.price}</div>
            </>,
            i,
            i === 0,
          ),
        )}
      </>
    );
  } else if (phone.screen === 'chat') {
    const msgs = ['Hi all! 👋', 'මමත් එනවා Ella 😍', 'Van එක 6ට එනවා 🚐'];
    body = (
      <>
        <div style={{ fontFamily: font, fontSize: 40, fontWeight: 700, marginBottom: 24 }}>Trip group 💬</div>
        {msgs.map((m, i) => row(<div style={{ fontFamily: font }}>{m}</div>, i, i === 1))}
      </>
    );
  } else {
    body = (
      <>
        <div style={{ fontSize: 34, color: '#666' }}>{phone.from ?? 'Colombo'} → </div>
        <div style={{ fontSize: 64, fontWeight: 900, marginBottom: 30 }}>{phone.to ?? 'Ella'}</div>
        {row(<div style={{ fontFamily: font }}>👤 Seat 1ක් විතරයි</div>, 0)}
        {row(<div style={{ fontFamily: font }}>🤝 අලුත් යාළුවෝ</div>, 1)}
        <div
          style={{
            marginTop: 30,
            background: BRAND,
            color: '#fff',
            borderRadius: 40,
            textAlign: 'center',
            padding: '26px 0',
            fontFamily: font,
            fontWeight: 700,
            fontSize: 44,
            transform: `scale(${1 + Math.max(0, Math.sin((t - 1.6) * 6)) * 0.06})`,
          }}
        >
          Book Seat ✓
        </div>
      </>
    );
  }

  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 380, display: 'flex', justifyContent: 'center', transform: `translateY(${y}px)` }}>
      <div
        style={{
          width: 660,
          height: 1000,
          background: '#111',
          borderRadius: 80,
          padding: 22,
          boxShadow: '0 40px 80px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{ width: '100%', height: '100%', background: '#fff', borderRadius: 60, overflow: 'hidden', fontFamily: font }}>
          <div style={{ background: BRAND, color: '#fff', padding: '50px 40px 26px', fontWeight: 900, fontSize: 46 }}>
            <span style={{ color: '#ffdd00' }}>Join</span>Trip
          </div>
          <div style={{ padding: 36 }}>{body}</div>
        </div>
      </div>
    </div>
  );
};
