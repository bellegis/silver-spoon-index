import { Pinecone } from '@pinecone-database/pinecone';

const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const index = pc.index('cookbook-recipes');

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { query } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    const embeddingResponse = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: query,
      }),
    });

    const embeddingData = await embeddingResponse.json();
    const embedding = embeddingData.data[0].embedding;

    const searchResults = await index.query({
      vector: embedding,
      topK: 500,
      includeMetadata: true,
    });

    const allMatches = searchResults.matches.map(match => ({
      title: match.metadata.title || 'Untitled',
      description: match.metadata.full_description || match.metadata.description || '',
      category: match.metadata.category || '',
      page: match.metadata.page || '',
      ingredients: match.metadata.ingredients || '',
      history: match.metadata.history || '',
      region: match.metadata.region || '',
      typical_setting: match.metadata.typical_setting || '',
      good_for: match.metadata.good_for || '',
      feeling: match.metadata.feeling || '',
      flavor_profile: match.metadata.flavor_profile || '',
      textures: match.metadata.textures || '',
      prep_time: match.metadata.prep_time || '',
      variations: match.metadata.variations || '',
      meal_prep: match.metadata.meal_prep || '',
      pairs_well_with: match.metadata.pairs_well_with || '',
      match_quality: match.metadata.match_quality || '',
      score: match.score,
    }));

    if (allMatches.length === 0) {
      return res.status(200).json({ primary: [], related: [] });
    }

    const topScore = allMatches[0].score;
    const primary = [];
    const related = [];

    for (let i = 0; i < allMatches.length; i++) {
      const match = allMatches[i];
      const scoreRatio = match.score / topScore;
      
      if (scoreRatio >= 0.85 || match.score >= 0.45) {
        primary.push(match);
      } else if (primary.length < 5 && match.score >= 0.38) {
        primary.push(match);
      } else {
        if (related.length < 10) {
          related.push(match);
        }
      }
    }

    if (primary.length > 50) {
      const strictCutoff = topScore * 0.90;
      const filtered = primary.filter(m => m.score >= strictCutoff);
      if (filtered.length >= 5) {
        const remaining = primary.filter(m => m.score < strictCutoff).slice(0, 10);
        return res.status(200).json({ 
          primary: filtered, 
          related: remaining 
        });
      }
    }

    res.status(200).json({ primary, related });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed', details: error.message });
  }
}
