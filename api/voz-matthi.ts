export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const texto = String(body?.texto || '')
      .replace(/[*#_`🚨⚠️✅⚖️🔒✨•|🧠]/g, ' ')
      .replace(/\bC\.I\./gi, 'cédula')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);

    if (!texto) {
      return res.status(400).json({ error: 'Texto vacío' });
    }

    const googleTtsKey = String(process.env.GOOGLE_TTS_API_KEY || process.env.GEMINI_API_KEY || '').trim();

    if (googleTtsKey) {
      try {
        const respGoogle = await fetch(
          `https://googleapis.com{encodeURIComponent(googleTtsKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              input: { text: texto },
              voice: {
                languageCode: 'es-US',
                name: 'es-US-Neural2-B',
                ssmlGender: 'MALE',
              },
              audioConfig: {
                audioEncoding: 'MP3',
                speakingRate: 1.03,
                pitch: -1.0,
              },
            }),
          }
        );

        if (respGoogle.ok) {
          const dataGoogle: any = await respGoogle.json();
          if (dataGoogle?.audioContent) {
            return res.status(200).json({
              ok: true,
              audioBase64: dataGoogle.audioContent,
              mimeType: 'audio/mp3',
            });
          }
        }
      } catch {}
    }

    const urlGoogleFree = `https://google.com{encodeURIComponent(
      texto.slice(0, 200)
    )}`;
    const respFree = await fetch(urlGoogleFree, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    });

    if (respFree.ok) {
      const arrayBuffer = await respFree.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      return res.status(200).json({
        ok: true,
        audioBase64: base64,
        mimeType: 'audio/mp3',
      });
    }

    return res.status(200).json({ ok: false });
  } catch (error: any) {
    return res.status(200).json({ ok: false, error: error?.message || 'Error TTS' });
  }
}
