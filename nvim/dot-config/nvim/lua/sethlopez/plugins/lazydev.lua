return {
    "folke/lazydev.nvim",
    ft = "lua",
    opts = {
        library = {
            {
                path = "${3rd}/luv/library",
                words = { "vim%.uv" },
            },
            -- Plugin specs use the Snacks global without requiring it.
            {
                path = "snacks.nvim",
                words = { "Snacks" },
            },
            "lazy.nvim",
        },
    },
}
