require("sethlopez.variables")
require("sethlopez.options")
require("sethlopez.autocmds")
require("sethlopez.keymap")
require("sethlopez.lazy")

-- Built-in :Undotree and :DiffTool. Load after lazy.setup(), which resets 'runtimepath'.
vim.cmd.packadd("nvim.undotree")
vim.cmd.packadd("nvim.difftool")
