from studio import fbm


def plain(film, height, mat, w=900, n=240):
    p = [w * (.12 * u + .88 * u ** 3) for u in (i / n * 2 - 1 for i in range(n + 1))]
    v = [(x, y, height(x, y) + fbm(x * .008, y * .008, 3, 3) * min(3, max(0, (max(abs(x), abs(y)) - 60) / 60))) for y in p for x in p]
    o = film.mesh('plain', v, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], mat, smooth=True)
    g = o.vertex_groups.new(name='grass')
    for i, (x, y, z) in enumerate(v):
        r = max(abs(x), abs(y))
        if 24 < r < 170: g.add([i], .10 * min(1, 40 / r), 'REPLACE')
    film.scatter(o, film.grass(height=.5, blades=40, width=.02, spread=.25, dry=.72), 14, (.6, 1.3), mask='grass', seed=3)
