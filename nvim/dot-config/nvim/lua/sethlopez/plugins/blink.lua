return {
    "saghen/blink.cmp",
    -- lspconfig also loads blink as a dependency when a file opens. These events cover
    -- the command line before any file is open.
    event = { "InsertEnter", "CmdlineEnter" },
    version = "1.*",
    opts = {
        keymap = {
            preset = "default",
        },
        appearance = {
            nerd_font_variant = "mono",
        },
        completion = {
            documentation = {
                auto_show = false,
            },
            ghost_text = {
                enabled = true,
            },
            menu = {
                draw = {
                    treesitter = { "lsp" },
                },
            },
        },
        cmdline = {
            keymap = {
                -- Keep the arrow keys for moving the cursor while the menu is open.
                ["<Left>"] = false,
                ["<Right>"] = false,
            },
            completion = {
                menu = {
                    -- Show the menu for : commands, not for / and ? searches.
                    auto_show = function(ctx)
                        return ctx.mode == "cmdwin" or vim.fn.getcmdtype() == ":"
                    end,
                },
            },
        },
        sources = {
            default = { "lsp", "path", "lazydev" },
            providers = {
                lazydev = {
                    module = "lazydev.integrations.blink",
                    score_offset = 100,
                },
            },
        },
        signature = {
            enabled = true,
        },
    },
}
