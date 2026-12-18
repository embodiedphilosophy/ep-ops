// Shown with a 403 when a signed-in person opens a place their role doesn't include (Staff, Business)
export default function Forbidden() {
  return (
    <main style={{ maxWidth: 480, margin: '15vh auto', padding: '0 24px', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontWeight: 500 }}>This part is for the directors</h1>
      <p>Your role doesn’t include this page. If you think it should, ask Jacob or Irene.</p>
      <p><a href="/ops">Back to This Week</a></p>
    </main>
  );
}
