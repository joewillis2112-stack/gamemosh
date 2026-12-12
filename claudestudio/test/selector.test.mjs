// Instance selectors and the Instance members found missing on 2026-12-12 (web/selector.js, web/datamodel.js), from
// Luau, against classes/Instance.yaml and datatypes/Collection.yaml:
// - FindFirstAncestorOfClass (ClassName exactly), FindFirstAncestorWhichIsA (IsA), GetActor (itself or an ancestor);
// - IsPropertyModified against Instance.new's value, ResetPropertyToDefault (and its errors);
// - QueryDescendants: ClassName (IsA), .Tag, #Name, [Property = value] (booleans, numbers, strings, quoted strings,
//   Enum items by name, BrickColors by name), [$Attribute], [$Attribute = value], numeric comparisons, the > and >>
//   combinators anchored at the root (> at the start: its children), comma lists, :not, :has (relative; > inside),
//   :in-radius, tree order, each instance once; invalid selectors are errors.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const ask = src => { out.length = 0; vm.run('ask', `print(${src})`); vm.step(0); return out.join('\n'); };
// The names of what a query returns, in order.
const q = (sel, root = 'workspace') => ask(`(function() local r = {} for _, i in ipairs(${root}:QueryDescendants(${JSON.stringify(sel)})) do table.insert(r, i.Name) end return table.concat(r, ",") end)()`);

vm.run('setup', `
local function new(cls, name, parent, props) local i = Instance.new(cls); i.Name = name; for k, v in pairs(props or {}) do i[k] = v end; i.Parent = parent; return i end
local orchard = new("Folder", "Orchard", workspace)
local tree = new("Model", "Tree", orchard)
local trunk = new("Part", "Trunk", tree, { Position = Vector3.new(0, 5, 0) })
local a1 = new("Part", "Apple1", tree, { Position = Vector3.new(3, 8, 0), Material = Enum.Material.Neon, BrickColor = BrickColor.new("Bright red") }); a1:AddTag("Apple"); a1:SetAttribute("Variety", "Fuji"); a1:SetAttribute("Flavor", 4)
local a2 = new("MeshPart", "Apple2", tree, { Position = Vector3.new(-3, 8, 0), CanCollide = false }); a2:AddTag("Apple"); a2:SetAttribute("Variety", "Gala"); a2:SetAttribute("Flavor", 7)
local leaf = new("WedgePart", "Leaf", a1, { Position = Vector3.new(3, 9, 0) }); leaf:AddTag("Leaf")
local wall = new("Model", "Wall", workspace)
new("Part", "Brick", wall, { Position = Vector3.new(100, 0, 0), Transparency = 0.5 })
new("Part", "Brick", wall, { Position = Vector3.new(102, 0, 0) })
local sign = new("Part", "Sign Post", workspace, { Position = Vector3.new(0, 0, 50) })
new("Attachment", "Hook", sign)
local actor = new("Actor", "Brain", workspace)
local inner = new("Folder", "Inner", actor)
new("Script", "Think", inner)
new("Tool", "Sword", tree)
`);
vm.step(0);
check(!out.some(l => l.startsWith('ERR')), `the scene builds (${out.filter(l => l.startsWith('ERR')).join(' ')})`);

// Ancestors and actors.
check(ask(`workspace.Orchard.Tree.Apple1.Leaf:FindFirstAncestorOfClass("Model").Name, workspace.Orchard.Tree.Apple1.Leaf:FindFirstAncestorOfClass("BasePart"), workspace.Orchard.Tree.Apple1.Leaf:FindFirstAncestorWhichIsA("BasePart").Name, workspace.Orchard.Tree.Apple1:FindFirstAncestorOfClass("Workspace") == workspace, workspace.Orchard:FindFirstAncestorOfClass("Model")`) === 'Tree nil Apple1 true nil',
  'FindFirstAncestorOfClass matches ClassName exactly (BasePart: nil); FindFirstAncestorWhichIsA by IsA; nil when none');
check(ask(`workspace.Brain.Inner.Think:GetActor().Name, workspace.Brain:GetActor().Name, workspace.Orchard:GetActor()`) === 'Brain Brain nil', 'GetActor: the nearest Actor, itself included; nil outside one');

// Property defaults.
check(ask(`workspace.Wall:GetChildren()[1]:IsPropertyModified("Transparency"), workspace.Wall:GetChildren()[2]:IsPropertyModified("Transparency"), workspace.Orchard.Tree.Apple1:IsPropertyModified("Material"), workspace.Orchard.Tree.Trunk:IsPropertyModified("Material"), workspace.Orchard.Tree.Trunk:IsPropertyModified("Name"), Instance.new("Part"):IsPropertyModified("Name"), Instance.new("Part"):IsPropertyModified("Size"), Instance.new("Part"):IsPropertyModified("Color")`) === 'true false true false true false false false',
  'IsPropertyModified: false on a new instance (its Name, Size, Color too), true once set (Transparency, Material, Name)');
check(ask(`(function() local p = Instance.new("Part"); p.Size = Vector3.new(9, 9, 9); p.Anchored = true; p.Material = Enum.Material.Wood; p:ResetPropertyToDefault("Size"); p:ResetPropertyToDefault("Anchored"); p:ResetPropertyToDefault("Material"); return p.Size == Instance.new("Part").Size, p.Anchored, p.Material.Name, p:IsPropertyModified("Size") end)()`) === 'true false Plastic false',
  'ResetPropertyToDefault puts back what Instance.new gives (Size, Anchored, Material)');
check(/not a valid property name/.test(ask(`pcall(function() return Instance.new("Part"):IsPropertyModified("Nope") end)`)) && /read only/.test(ask(`pcall(function() Instance.new("Part"):ResetPropertyToDefault("ClassName") end)`) + ask(`pcall(function() Instance.new("Part"):ResetPropertyToDefault("AssemblyMass") end)`)),
  'a name that isn\'t a property is an error; a read-only property can\'t be reset');

// Filters.
check(q('MeshPart') === 'Apple2', 'ClassName: MeshPart');
check(q('BasePart') === 'Terrain,Trunk,Apple1,Leaf,Apple2,Brick,Brick,Sign Post', `ClassName by IsA (Terrain too), in tree order (${q('BasePart')})`);
check(q('.Apple') === 'Apple1,Apple2' && q('#Brick') === 'Brick,Brick' && q('#"Sign Post"') === 'Sign Post', '.Tag, #Name (both bricks), a quoted name');
check(q('[CanCollide = false]') === 'Apple2' && q('[Transparency = 0.5]') === 'Brick' && q('[Name = Trunk]') === 'Trunk' && q("[Name = 'Sign Post']") === 'Sign Post', 'property values: a boolean, a number, a bare word, a quoted string');
check(q('[Material = Neon]') === 'Apple1' && q('Part[BrickColor = "Bright red"]') === 'Apple1', 'an Enum property by its item\'s name; a BrickColor by its name (OURS)');
check(q('[$Variety]') === 'Apple1,Apple2' && q('[$Variety = Fuji]') === 'Apple1' && q('Model.Apple[$Variety = Fuji]') === '' && q('BasePart.Apple[$Variety = Fuji][$Flavor = 4]') === 'Apple1', 'attributes: present, equal; filters on one instance all hold');
check(q('[$Flavor > 4]') === 'Apple2' && q('[$Flavor >= 4]') === 'Apple1,Apple2' && q('[$Flavor < 5]') === 'Apple1' && q('[Transparency <= 0.5]').split(',').length === 8, 'numeric comparisons on attributes and properties');

// Combinators, anchored at the root.
check(q('Model#Wall > Part#Brick') === 'Brick,Brick' && q('Model > .Leaf') === '' && q('Model >> .Leaf') === 'Leaf' && q('Model .Leaf') === 'Leaf', '> children, >> descendants; spaces alone are >> (OURS)');
check(q('> Part') === 'Sign Post' && q('>> Part').split(',').length === 5 && q('Part') === q('>> Part'), 'a leading > is the root\'s children; a selector starts with >> by default');
check(q('Workspace > Folder') === '' && q('Folder > Model', 'workspace.Orchard') === '' && q('> Model', 'workspace.Orchard') === 'Tree', 'what a selector walks through stays inside the root (the root itself never matches)');
check(q('Tree > Apple1', 'workspace.Orchard') === '' && q('Model#Tree > #Apple1', 'workspace.Orchard') === 'Apple1', 'a bare word is a ClassName, not a Name');
check(q('MeshPart.Apple, Part[$Variety = Fuji], .Apple') === 'Apple1,Apple2', 'a comma list is a union, each instance once, in tree order');

// Pseudo-classes.
check(q(':not(BasePart, Attachment, Script, Camera, Terrain)') === 'Orchard,Tree,Sword,Wall,Brain,Inner', `:not(list) (${q(':not(BasePart, Attachment, Script, Camera, Terrain)')})`);
check(q(':not([$Variety])').split(',').includes('Trunk') && !q(':not([$Variety])').split(',').includes('Apple1'), ':not([$Attribute]): without the attribute');
check(q('BasePart:not(Model > .Apple)') === 'Terrain,Trunk,Leaf,Brick,Brick,Sign Post', ':not with a combinator inside');
check(q(':has(Tool)') === 'Orchard,Tree' && q('Model:has(> .Apple)') === 'Tree' && q('Folder:has(> .Apple)') === '' && q('BasePart:has(> :not(Attachment))') === 'Apple1', ':has: descendants by default, > for children, :not inside');
check(q('BasePart:in-radius(4.5, .Apple)') === 'Trunk,Leaf' && q('BasePart:in-radius(4.2, .Apple)') === 'Leaf', `:in-radius between positions: the trunk 4.24 studs from Apple1, the leaf 1 (${q('BasePart:in-radius(4.5, .Apple)')})`);
check(q('.Apple:in-radius(6.5, .Apple)') === 'Apple1,Apple2' && q('.Apple:in-radius(5.9, .Apple)') === '', ':in-radius: the two apples are 6 studs apart; never within the radius of itself');
check(q('Model:in-radius(4, #Trunk)') === 'Tree' && q('Model:in-radius(5, #Trunk)') === 'Tree,Sword,Brain' && q('Attachment:in-radius(1, #"Sign Post")') === 'Hook' && q('Folder:in-radius(1000, Part)') === '', ':in-radius: a Model by its pivot (the empty Tool and Actor are Models with pivots at the origin, 5 studs from the trunk), an Attachment by its world position; a Folder has none');

// Errors.
for (const bad of ['Part[', 'Part[CanCollide]', ':nope(Part)', 'Part,', '[$X > big]', '> ', '#', 'Part)']) check(/Invalid selector/.test(ask(`pcall(function() return workspace:QueryDescendants(${JSON.stringify(bad)}) end)`)), `an invalid selector is an error: ${bad}`);
check(/Invalid selector/.test(ask(`pcall(function() return workspace:QueryDescendants(5) end)`)), 'a selector that isn\'t a string is an error');

console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
