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
        fuzzy = {
            implementation = "lua",
        },
        signature = {
            enabled = true,
        },
    },
}
