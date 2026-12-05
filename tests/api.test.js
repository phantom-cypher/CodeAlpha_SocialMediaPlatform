const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

async function startTestServer() {
  const { app, db } = createApp({ dbPath: ':memory:' });
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const { port } = server.address();
  return { server, db, baseUrl: `http://127.0.0.1:${port}` };
}

function extractCookie(res) {
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const raw = setCookie.find((c) => c.startsWith('social_token='));
  return raw ? raw.split(';')[0] : '';
}

test('seeded feed, user registration, login by username, and profile editing', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    const feedRes = await fetch(`${baseUrl}/api/posts`);
    assert.equal(feedRes.status, 200);
    const feedData = await feedRes.json();
    assert.equal(feedData.posts.length, 4);

    // Register a new user
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Jordan Lee',
        username: 'jordan_lee',
        email: 'jordan@example.com',
        bio: 'Web builder',
        password: 'password123',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = extractCookie(regRes);
    assert.ok(cookie.startsWith('social_token='));

    // Duplicate username rejected
    const dupUser = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Other Jordan',
        username: 'jordan_lee',
        email: 'other@example.com',
        password: 'password123',
      }),
    });
    assert.equal(dupUser.status, 409);

    // Login using username
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'jordan_lee', password: 'password123' }),
    });
    assert.equal(loginRes.status, 200);

    // Update profile
    const patchRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Jordan K. Lee', bio: 'Updated bio' }),
    });
    assert.equal(patchRes.status, 200);
    const patchData = await patchRes.json();
    assert.equal(patchData.user.name, 'Jordan K. Lee');
    assert.equal(patchData.user.bio, 'Updated bio');
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});

test('posts, likes, comments, follow system, following feed, and ownership checks', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    // Login as Maya and Devon
    const mayaLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'maya@kith.social', password: 'password123' }),
    });
    const mayaCookie = extractCookie(mayaLogin);

    // Register Jordan (follows nobody initially)
    const jordanReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Jordan Lee',
        username: 'jordan_lee',
        email: 'jordan@example.com',
        password: 'password123',
      }),
    });
    const jordanCookie = extractCookie(jordanReg);
    const jordanUser = (await jordanReg.json()).user;

    // Jordan creates a post
    const createRes = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: jordanCookie },
      body: JSON.stringify({ content: 'Hello from Jordan!', topic: 'Engineering' }),
    });
    assert.equal(createRes.status, 201);
    const createdPost = (await createRes.json()).post;
    assert.equal(createdPost.content, 'Hello from Jordan!');

    // Maya likes Jordan's post twice (toggle on -> toggle off -> toggle on)
    const like1 = await (
      await fetch(`${baseUrl}/api/posts/${createdPost.id}/like`, {
        method: 'POST',
        headers: { Cookie: mayaCookie },
      })
    ).json();
    assert.equal(like1.liked, true);
    assert.equal(like1.likes_count, 1);

    const like2 = await (
      await fetch(`${baseUrl}/api/posts/${createdPost.id}/like`, {
        method: 'POST',
        headers: { Cookie: mayaCookie },
      })
    ).json();
    assert.equal(like2.liked, false);
    assert.equal(like2.likes_count, 0);

    // Maya comments on Jordan's post
    const commentRes = await fetch(`${baseUrl}/api/posts/${createdPost.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: mayaCookie },
      body: JSON.stringify({ content: 'Welcome to Kith, Jordan!' }),
    });
    assert.equal(commentRes.status, 201);
    const commentData = await commentRes.json();
    assert.equal(commentData.comments_count, 1);

    // Maya cannot delete Jordan's post
    const forbiddenDel = await fetch(`${baseUrl}/api/posts/${createdPost.id}`, {
      method: 'DELETE',
      headers: { Cookie: mayaCookie },
    });
    assert.equal(forbiddenDel.status, 403);

    // Self-follow fails
    const selfFollow = await fetch(`${baseUrl}/api/users/${jordanUser.id}/follow`, {
      method: 'POST',
      headers: { Cookie: jordanCookie },
    });
    assert.equal(selfFollow.status, 400);

    // Jordan follows Maya -> Jordan's Following feed now includes Maya's posts + Jordan's own post
    const mayaProfile = await (await fetch(`${baseUrl}/api/users/maya_lin`)).json();
    const followRes = await fetch(`${baseUrl}/api/users/${mayaProfile.profile.id}/follow`, {
      method: 'POST',
      headers: { Cookie: jordanCookie },
    });
    assert.equal(followRes.status, 200);
    const followData = await followRes.json();
    assert.equal(followData.following, true);

    const followingFeed = await (
      await fetch(`${baseUrl}/api/posts?feed=following`, {
        headers: { Cookie: jordanCookie },
      })
    ).json();
    assert.equal(followingFeed.posts.length, 2);

    // Jordan deletes own post
    const delOwn = await fetch(`${baseUrl}/api/posts/${createdPost.id}`, {
      method: 'DELETE',
      headers: { Cookie: jordanCookie },
    });
    assert.equal(delOwn.status, 200);
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});

test('static frontend HTML pages load cleanly', async () => {
  const { server, db, baseUrl } = await startTestServer();
  try {
    for (const page of ['/', '/profile.html', '/auth.html']) {
      const res = await fetch(`${baseUrl}${page}`);
      assert.equal(res.status, 200, `Expected 200 for ${page}`);
      const html = await res.text();
      assert.ok(html.includes('Kith Social'));
    }
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});
