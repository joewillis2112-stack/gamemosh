local RS = game:GetService("ReplicatedStorage")
local Util = require(RS.Shared.Util)
print("server", Util.double(21), Util.answer, require(RS.Shared.Strings).greeting, require(RS.Shared.Settings).names[2], RS.Shared.Readme.Value, RS.Shared.Config.ClassName, RS.Shared.Config.Lives.Value, require(RS.Lib).name)
