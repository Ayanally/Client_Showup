-- Pilot Seed for One4All (The Third Spot + Base Cookbook Menu)
-- Default pilot admin password: one4all-pilot-2027 (change via scripts/hash-password.mjs before production!)

INSERT OR IGNORE INTO cafes (
  id, slug, name, tagline, google_place_id, whatsapp_number,
  admin_password_hash, booking_enabled, nutrition_enabled
) VALUES (
  'cafe_third_spot',
  'the-third-spot',
  'The Third Spot',
  'Stop paying the wait tax.',
  '',
  '',
  'sha256$thirdspot2027$7ef2dc688c160bda18574ca7f9d48c7338835a920a1621a7d4e8866516b805ee',
  0,
  1
);

INSERT OR IGNORE INTO categories (
  id, cafe_id, slug, name, italic_subtitle, description,
  section_label, video_url, video_duration_label, poster_url, default_item_id, sort_order
) VALUES
  ('cat_noodles', 'cafe_third_spot', 'noodles', 'Noodles', 'wok-tossed & aromatic', 'Comfort, flavour and everything in between.', 'CHOOSE YOUR NOODLES', '', '0:12', 'assets/noodles.jpg', 'paneer-noodles', 1),
  ('cat_pizza', 'cafe_third_spot', 'pizza', 'Pizza', 'stone-baked & blistered', 'Hand-stretched sourdough baked until golden and bubbling.', 'CHOOSE YOUR PIZZA', '', '0:14', 'assets/pizza.jpg', 'margherita-pizza', 2),
  ('cat_pasta', 'cafe_third_spot', 'pasta', 'Pasta', 'silky & slow-simmered', 'Al dente ribbons coated in rich, velvety kitchen sauces.', 'CHOOSE YOUR PASTA', '', '0:12', 'assets/pasta.jpg', 'alfredo-pasta', 3),
  ('cat_burgers', 'cafe_third_spot', 'burgers', 'Burgers', 'pressed & brioche-bunned', 'Toasted butter brioche stacked with crisp textures and bold sauces.', 'CHOOSE YOUR BURGER', '', '0:11', 'assets/burgers.jpg', 'cheese-burger', 4),
  ('cat_desserts', 'cafe_third_spot', 'desserts', 'Desserts', 'warm & bittersweet', 'Crafted to linger long after the last spoonful.', 'CHOOSE YOUR DESSERT', '', '0:10', 'assets/desserts.jpg', 'tiramisu', 5);

INSERT OR IGNORE INTO items (
  id, cafe_id, category_id, name, description, price, image_url,
  is_available, is_bestseller, is_chef_special, tags_json, serving_size, nutrition_json, sort_order
) VALUES
  ('paneer-noodles', 'cafe_third_spot', 'cat_noodles', 'Paneer Noodles', 'Wok-tossed noodles with crisp seared paneer, scallions & sesame.', 180, 'assets/noodles.jpg', 1, 1, 0, '["veg","dairy"]', 'Per serving (340 g)', '{"calories":420,"protein":14,"carbohydrates":58,"fat":15,"fibre":4,"sugar":6,"sodium":680}', 1),
  ('schezwan-noodles', 'cafe_third_spot', 'cat_noodles', 'Schezwan Noodles', 'Fiery house-roasted red chilli paste with crunchy bell peppers.', 160, 'assets/noodles.jpg', 1, 0, 0, '["veg","vegan"]', 'Per serving (320 g)', '{"calories":390,"protein":9,"carbohydrates":61,"fat":12,"fibre":5,"sugar":7,"sodium":790}', 2),
  ('veg-hakka-noodles', 'cafe_third_spot', 'cat_noodles', 'Veg Hakka Noodles', 'Classic smoky street-style noodles with julienned garden greens.', 150, 'assets/noodles.jpg', 1, 0, 0, '["veg","vegan"]', 'Per serving (310 g)', '{"calories":355,"protein":8,"carbohydrates":56,"fat":10,"fibre":5,"sugar":4,"sodium":640}', 3),
  ('chilli-garlic-noodles', 'cafe_third_spot', 'cat_noodles', 'Chilli Garlic Noodles', 'Fragrant burnt garlic, crushed red chillies & spring onions.', 170, 'assets/noodles.jpg', 1, 0, 0, '["veg","vegan"]', 'Per serving (315 g)', '{"calories":375,"protein":9,"carbohydrates":57,"fat":12,"fibre":4,"sugar":5,"sodium":720}', 4),
  ('manchurian-noodles', 'cafe_third_spot', 'cat_noodles', 'Manchurian Noodles', 'Silky noodles paired with crisp veggie dumplings in savoury glaze.', 190, 'assets/noodles.jpg', 1, 0, 0, '["veg"]', 'Per serving (360 g)', '{"calories":465,"protein":11,"carbohydrates":64,"fat":18,"fibre":5,"sugar":8,"sodium":830}', 5),
  ('singapore-noodles', 'cafe_third_spot', 'cat_noodles', 'Singapore Noodles', 'Curried vermicelli tossed with sweet peppers & spiced crunch.', 200, 'assets/noodles.jpg', 1, 0, 0, '["veg"]', 'Per serving (330 g)', '{"calories":405,"protein":10,"carbohydrates":59,"fat":13,"fibre":5,"sugar":6,"sodium":710}', 6),

  ('margherita-pizza', 'cafe_third_spot', 'cat_pizza', 'Margherita Pizza', 'Crushed San Marzano tomatoes, fresh mozzarella & sweet basil.', 199, 'assets/pizza.jpg', 1, 1, 0, '["veg","dairy","gluten"]', 'Per serving (280 g)', '{"calories":540,"protein":21,"carbohydrates":66,"fat":20,"fibre":3,"sugar":6,"sodium":860}', 1),
  ('farmhouse-pizza', 'cafe_third_spot', 'cat_pizza', 'Farmhouse Pizza', 'Charred bell peppers, roasted mushrooms, sweet corn & red onion.', 299, 'assets/pizza.jpg', 1, 0, 0, '["veg","dairy","gluten"]', 'Per serving (320 g)', '{"calories":610,"protein":22,"carbohydrates":70,"fat":24,"fibre":6,"sugar":8,"sodium":920}', 2),
  ('paneer-tikka-pizza', 'cafe_third_spot', 'cat_pizza', 'Paneer Tikka Pizza', 'Tandoor-spiced cottage cheese, pickled onions & mint crema.', 279, 'assets/pizza.jpg', 1, 1, 0, '["veg","dairy","gluten"]', 'Per serving (330 g)', '{"calories":660,"protein":27,"carbohydrates":68,"fat":28,"fibre":4,"sugar":7,"sodium":980}', 3),
  ('schezwan-pizza', 'cafe_third_spot', 'cat_pizza', 'Schezwan Pizza', 'Smoky Schezwan glaze, crisp peppers, scallions & melted cheddar.', 249, 'assets/pizza.jpg', 1, 0, 0, '["veg","dairy","gluten"]', 'Per serving (310 g)', '{"calories":625,"protein":21,"carbohydrates":69,"fat":25,"fibre":4,"sugar":9,"sodium":1020}', 4),

  ('alfredo-pasta', 'cafe_third_spot', 'cat_pasta', 'Alfredo Pasta', 'Creamy aged parmesan, roasted garlic butter & cracked pepper.', 229, 'assets/pasta.jpg', 1, 1, 0, '["veg","dairy","gluten"]', 'Per serving (310 g)', '{"calories":580,"protein":18,"carbohydrates":54,"fat":31,"fibre":3,"sugar":5,"sodium":780}', 1),
  ('arrabbiata-pasta', 'cafe_third_spot', 'cat_pasta', 'Arrabbiata Pasta', 'Slow-simmered plum tomatoes, garlic confit & Calabrian chilli.', 199, 'assets/pasta.jpg', 1, 0, 0, '["veg","vegan","gluten"]', 'Per serving (300 g)', '{"calories":430,"protein":13,"carbohydrates":62,"fat":13,"fibre":5,"sugar":8,"sodium":740}', 2),
  ('pink-sauce-pasta', 'cafe_third_spot', 'cat_pasta', 'Pink Sauce Pasta', 'Velvety tomato reduction swirled with cream & fresh oregano.', 249, 'assets/pasta.jpg', 1, 0, 0, '["veg","dairy","gluten"]', 'Per serving (310 g)', '{"calories":510,"protein":16,"carbohydrates":58,"fat":22,"fibre":4,"sugar":7,"sodium":760}', 3),
  ('pesto-pasta', 'cafe_third_spot', 'cat_pasta', 'Pesto Pasta', 'Stone-ground sweet basil, toasted pine nuts & olive oil.', 269, 'assets/pasta.jpg', 1, 0, 0, '["veg","nuts","dairy","gluten"]', 'Per serving (295 g)', '{"calories":545,"protein":16,"carbohydrates":52,"fat":29,"fibre":4,"sugar":3,"sodium":690}', 4),

  ('classic-veg-burger', 'cafe_third_spot', 'cat_burgers', 'Classic Veg Burger', 'Herb-crusted garden patty, crisp lettuce, tomato & mustard.', 129, 'assets/burgers.jpg', 1, 0, 0, '["veg","gluten"]', 'Per serving (220 g)', '{"calories":395,"protein":11,"carbohydrates":46,"fat":17,"fibre":4,"sugar":6,"sodium":620}', 1),
  ('cheese-burger', 'cafe_third_spot', 'cat_burgers', 'Cheese Burger', 'Double melted aged cheddar, caramelized onions & house pickles.', 159, 'assets/burgers.jpg', 1, 1, 0, '["veg","dairy","gluten"]', 'Per serving (240 g)', '{"calories":470,"protein":16,"carbohydrates":45,"fat":24,"fibre":3,"sugar":7,"sodium":790}', 2),
  ('paneer-burger', 'cafe_third_spot', 'cat_burgers', 'Paneer Burger', 'Crispy spiced paneer slab, smoky chipotle crema & crunchy slaw.', 179, 'assets/burgers.jpg', 1, 0, 0, '["veg","dairy","gluten"]', 'Per serving (255 g)', '{"calories":520,"protein":20,"carbohydrates":47,"fat":27,"fibre":3,"sugar":6,"sodium":810}', 3),
  ('crispy-veg-burger', 'cafe_third_spot', 'cat_burgers', 'Crispy Veg Burger', 'Golden panko-fried patty, crunchy iceberg & roasted garlic aioli.', 149, 'assets/burgers.jpg', 1, 0, 0, '["veg","gluten"]', 'Per serving (235 g)', '{"calories":445,"protein":12,"carbohydrates":49,"fat":22,"fibre":4,"sugar":5,"sodium":680}', 4),

  ('tiramisu', 'cafe_third_spot', 'cat_desserts', 'Tiramisu', 'Espresso-soaked savoiardi layered with mascarpone & dark cocoa.', 199, 'assets/desserts.jpg', 1, 1, 0, '["veg","dairy","gluten"]', 'Per serving (150 g)', '{"calories":340,"protein":6,"carbohydrates":34,"fat":20,"fibre":1,"sugar":21,"sodium":130}', 1),
  ('chocolate-brownie', 'cafe_third_spot', 'cat_desserts', 'Chocolate Brownie', 'Dense 70% dark chocolate fudge square with crackly glazed top.', 149, 'assets/desserts.jpg', 1, 0, 0, '["veg","dairy","eggless"]', 'Per serving (130 g)', '{"calories":380,"protein":5,"carbohydrates":44,"fat":21,"fibre":3,"sugar":28,"sodium":165}', 2),
  ('cheesecake', 'cafe_third_spot', 'cat_desserts', 'Cheesecake', 'Velvety baked cream cheese resting on a buttery biscuit crumb.', 219, 'assets/desserts.jpg', 1, 0, 0, '["veg","dairy","eggless"]', 'Per serving (155 g)', '{"calories":410,"protein":7,"carbohydrates":38,"fat":26,"fibre":1,"sugar":24,"sodium":230}', 3),
  ('sizzling-brownie', 'cafe_third_spot', 'cat_desserts', 'Sizzling Brownie', 'Warm fudge brownie with vanilla bean cream & hot chocolate pour.', 229, 'assets/desserts.jpg', 1, 0, 0, '["veg","dairy","eggless"]', 'Per serving (210 g)', '{"calories":515,"protein":7,"carbohydrates":62,"fat":27,"fibre":3,"sugar":41,"sodium":210}', 4);
