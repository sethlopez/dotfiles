-- https://github.com/stevearc/quicker.nvim
return {
    "stevearc/quicker.nvim",
    -- setup() re-renders lists that are already open, so the first window is formatted.
    ft = "qf",
    opts = {
        keys = {
            {
                ">",
                function()
                    require("quicker").expand({ before = 2, after = 2, add_to_existing = true })
                end,
                desc = "Expand Context",
            },
            {
                "<",
                function()
                    require("quicker").collapse()
                end,
                desc = "Collapse Context",
            },
        },
    },
}
